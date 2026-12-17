// Checks the Cevanos Trigger against the built package: `npm run build && npm test`.
// The API is an in-memory stand-in that answers like Cevanos's /v1/webhooks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';

import { isGenuine, TOLERANCE_SECONDS } from '../dist/nodes/CevanosTrigger/signature.js';
import { CevanosTrigger } from '../dist/nodes/CevanosTrigger/CevanosTrigger.node.js';

// Signed by the backend's own `signature()` (cxops.core_api.modules.action.webhooks).
const VECTOR = {
	secret: 'whsec_test_vector_not_a_real_secret', // pragma: allowlist secret
	body: '{"event":"conversation.escalated","event_id":"9313a3af-a8d2-4ec6-8b8e-ed704f2e0586","delivered_at":"2026-12-16T15:27:00.899439+00:00","data":{"agent_id":"01a27f76-bf02-7337-8536-31442664fcd1","conversation_id":"2f3067e7-a3d3-485f-b2e7-d9acc0dbfa2e"}}',
	header: 't=1797434820,v1=d11b68fe10dc90bf26b873324a9a4955a9b03d6b69458e46dd4e48e067c50622',
	t: 1797434820,
};

function sign(secret, body, t) {
	const v1 = createHmac('sha256', secret).update(`${t}.${body}`).digest('hex');
	return `t=${t},v1=${v1}`;
}

test('a delivery signed by the backend is genuine', () => {
	assert.equal(
		isGenuine(VECTOR.secret, VECTOR.header, Buffer.from(VECTOR.body), VECTOR.t + 2),
		true,
	);
});

test('anything else is not', () => {
	const body = Buffer.from(VECTOR.body);
	const now = VECTOR.t + 2;
	assert.equal(isGenuine('whsec_other', VECTOR.header, body, now), false, 'another secret');
	assert.equal(
		isGenuine(VECTOR.secret, VECTOR.header, Buffer.from(VECTOR.body + ' '), now),
		false,
		'changed body',
	);
	assert.equal(
		isGenuine(VECTOR.secret, VECTOR.header, body, VECTOR.t + TOLERANCE_SECONDS + 1),
		false,
		'too old',
	);
	assert.equal(
		isGenuine(VECTOR.secret, VECTOR.header, body, VECTOR.t - TOLERANCE_SECONDS - 1),
		false,
		'from the future',
	);
	assert.equal(isGenuine(VECTOR.secret, undefined, body, now), false, 'no header');
	assert.equal(isGenuine(VECTOR.secret, 'v1=abc', body, now), false, 'no timestamp');
	assert.equal(isGenuine(VECTOR.secret, `t=${VECTOR.t},v1=zz`, body, now), false, 'not hex');
	assert.equal(isGenuine('', VECTOR.header, body, now), false, 'no secret stored');
	assert.equal(isGenuine(VECTOR.secret, VECTOR.header, undefined, now), false, 'no raw body');
});

/** An in-memory Cevanos holding the key's own webhooks. */
function fakeCevanos() {
	const hooks = new Map();
	let n = 0;
	const calls = [];
	const refuse = (status, code) => {
		const error = new Error(`Request failed with status code ${status}`);
		error.response = { status, data: { error: { code, message: code } } };
		return error;
	};
	return {
		hooks,
		calls,
		async request(_credential, options) {
			const path = options.url.replace('https://api.test', '');
			calls.push(`${options.method} ${path}`);
			if (options.method === 'GET' && path === '/v1/webhooks') {
				return { data: [...hooks.values()].map(({ secret, ...h }) => h) };
			}
			if (options.method === 'POST' && path === '/v1/webhooks') {
				if ([...hooks.values()].some((h) => h.url === options.body.url)) {
					throw refuse(409, 'url_already_registered');
				}
				const hook = { id: `wh_${++n}`, enabled: true, ...options.body, secret: `whsec_${n}` };
				hooks.set(hook.id, hook);
				return { data: hook };
			}
			const stop = path.match(/^\/v1\/webhooks\/(.+)$/);
			if (options.method === 'DELETE' && stop) {
				if (!hooks.delete(decodeURIComponent(stop[1]))) throw refuse(404, 'webhook_not_found');
				return {};
			}
			throw new Error(`unexpected ${options.method} ${path}`);
		},
	};
}

function hookContext(api, { url, events, staticData = {} }) {
	return {
		staticData,
		getWorkflowStaticData: () => staticData,
		getNodeWebhookUrl: () => url,
		getNodeParameter: (name) => ({ events })[name],
		getWorkflow: () => ({ id: '1', name: 'Escalations', active: true }),
		getCredentials: async () => ({ apiKey: 'cvn_sk_test', baseUrl: 'https://api.test/' }),
		logger: { warn: () => {} },
		getNode: () => ({
			id: 'n',
			name: 'Cevanos Trigger',
			type: 'n8n-nodes-cevanos.cevanosTrigger',
			typeVersion: 1,
			position: [0, 0],
			parameters: {},
		}),
		helpers: {
			httpRequestWithAuthentication: (credential, options) => api.request(credential, options),
		},
	};
}

const methods = new CevanosTrigger().webhookMethods.default;
const URL = 'https://n8n.example/webhook/abc/webhook';

test('activating starts one webhook and keeps its id and secret', async () => {
	const api = fakeCevanos();
	const ctx = hookContext(api, { url: URL, events: ['conversation.escalated'] });
	assert.equal(await methods.checkExists.call(ctx), false);
	assert.equal(await methods.create.call(ctx), true);
	assert.equal(api.hooks.size, 1);
	const [hook] = api.hooks.values();
	assert.deepEqual(
		{ name: hook.name, url: hook.url, events: hook.events },
		{ name: 'n8n: Escalations', url: URL, events: ['conversation.escalated'] },
	);
	assert.deepEqual(ctx.staticData, { webhookId: hook.id, secret: hook.secret });
	assert.equal(await methods.checkExists.call(ctx), true, 'found again on the next activation');
});

test('changing the events replaces the webhook', async () => {
	const api = fakeCevanos();
	const ctx = hookContext(api, { url: URL, events: ['conversation.escalated'] });
	await methods.create.call(ctx);
	const changed = hookContext(api, {
		url: URL,
		events: ['conversation.closed'],
		staticData: ctx.staticData,
	});
	assert.equal(await methods.checkExists.call(changed), false);
	assert.equal(api.hooks.size, 0, 'the old one is stopped');
	assert.deepEqual(changed.staticData, {});
	await methods.create.call(changed);
	assert.deepEqual(
		[...api.hooks.values()].map((h) => h.events),
		[['conversation.closed']],
	);
});

test('a webhook left over from a lost activation is replaced, not refused', async () => {
	const api = fakeCevanos();
	await methods.create.call(hookContext(api, { url: URL, events: ['conversation.escalated'] }));
	const fresh = hookContext(api, { url: URL, events: ['conversation.escalated'] });
	assert.equal(await methods.create.call(fresh), true);
	assert.equal(api.hooks.size, 1);
	assert.equal(fresh.staticData.webhookId, [...api.hooks.keys()][0]);
});

test('deactivating stops the webhook, and one already gone is fine', async () => {
	const api = fakeCevanos();
	const ctx = hookContext(api, { url: URL, events: ['conversation.escalated'] });
	await methods.create.call(ctx);
	assert.equal(await methods.delete.call(ctx), true);
	assert.equal(api.hooks.size, 0);
	assert.deepEqual(ctx.staticData, {});
	const gone = hookContext(api, {
		url: URL,
		events: [],
		staticData: { webhookId: 'wh_9', secret: 's' },
	});
	assert.equal(await methods.delete.call(gone), true);
	assert.deepEqual(gone.staticData, {});
});

function webhookContext({ secret, header, body }) {
	const sent = {};
	const response = {
		status(code) {
			sent.status = code;
			return response;
		},
		json(payload) {
			sent.json = payload;
			return response;
		},
	};
	return {
		sent,
		getWorkflowStaticData: () => ({ webhookId: 'wh_1', secret }),
		getRequestObject: () => ({ rawBody: Buffer.from(body) }),
		getHeaderData: () => (header ? { 'cxops-signature': header } : {}),
		getResponseObject: () => response,
		getBodyData: () => JSON.parse(body),
		helpers: { returnJsonArray: (data) => [{ json: data }] },
	};
}

test('a genuine delivery starts the workflow with the event', async () => {
	const body = VECTOR.body;
	const ctx = webhookContext({
		secret: 'whsec_1',
		header: sign('whsec_1', body, Math.floor(Date.now() / 1000)),
		body,
	});
	const result = await new CevanosTrigger().webhook.call(ctx);
	assert.equal(result.workflowData[0][0].json.event, 'conversation.escalated');
	assert.equal(ctx.sent.status, undefined);
});

test('a delivery that does not match is refused with 401 and starts nothing', async () => {
	const body = VECTOR.body;
	const now = Math.floor(Date.now() / 1000);
	for (const header of [
		sign('whsec_other', body, now),
		undefined,
		sign('whsec_1', body, now - 3600),
	]) {
		const ctx = webhookContext({ secret: 'whsec_1', header, body });
		const result = await new CevanosTrigger().webhook.call(ctx);
		assert.deepEqual(result, { noWebhookResponse: true });
		assert.equal(ctx.sent.status, 401);
	}
});

test("a refusal surfaces Cevanos's own reason, not just the status", async () => {
	const api = {
		async request() {
			const error = new Error('Request failed with status code 403');
			error.response = {
				status: 403,
				data: {
					error: {
						code: 'missing_scope',
						message: 'This API key does not have the `webhooks:manage` permission.',
					},
				},
			};
			throw error;
		},
	};
	const ctx = hookContext(api, { url: URL, events: ['conversation.escalated'] });
	await assert.rejects(methods.create.call(ctx), (error) => {
		assert.equal(error.message, 'This API key does not have the `webhooks:manage` permission.');
		assert.equal(error.description, 'Cevanos error code: missing_scope');
		assert.equal(String(error.httpCode), '403');
		return true;
	});
	assert.deepEqual(ctx.staticData, {}, 'nothing kept');
});
