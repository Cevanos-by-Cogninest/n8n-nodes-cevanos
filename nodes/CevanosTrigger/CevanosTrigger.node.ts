import type {
	IDataObject,
	IHookFunctions,
	ILoadOptionsFunctions,
	INodePropertyOptions,
	INodeType,
	INodeTypeDescription,
	IWebhookFunctions,
	IWebhookResponseData,
} from 'n8n-workflow';
import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import { cevanosApiAttempt, cevanosApiRequest } from '../shared/transport';
import { isGenuine } from './signature';

interface WebhookEvent {
	event: string;
	description: string;
	emitted_by_this_build: boolean;
}

interface Webhook {
	id: string;
	url: string;
	events: string[];
	enabled: boolean;
}

const NAME_LIMIT = 150;

function sameEvents(a: string[], b: string[]): boolean {
	return a.length === b.length && [...a].sort().join(',') === [...b].sort().join(',');
}

/** The key's own webhooks: the ones its creator started. */
async function ownWebhooks(context: IHookFunctions): Promise<Webhook[]> {
	const response = await cevanosApiRequest.call(context, 'GET', '/v1/webhooks');
	return (response.data as unknown as Webhook[]) ?? [];
}

/** Stops a webhook; one that is already gone counts as stopped. */
async function stop(context: IHookFunctions, id: string): Promise<void> {
	const path = `/v1/webhooks/${encodeURIComponent(id)}`;
	await cevanosApiAttempt.call(context, 'DELETE', path, undefined, ['404']);
}

export class CevanosTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Cevanos Trigger',
		name: 'cevanosTrigger',
		icon: { light: 'file:../../icons/cevanos.svg', dark: 'file:../../icons/cevanos.dark.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: '={{$parameter["events"].join(", ")}}',
		description: 'Starts the workflow when something happens in Cevanos',
		defaults: { name: 'Cevanos Trigger' },
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'cevanosApi', required: true }],
		webhooks: [
			{
				name: 'default',
				httpMethod: 'POST',
				responseMode: 'onReceived',
				path: 'webhook',
			},
		],
		properties: [
			{
				displayName: 'Event Names or IDs',
				name: 'events',
				type: 'multiOptions',
				typeOptions: { loadOptionsMethod: 'getEvents' },
				required: true,
				default: [],
				description:
					'The Cevanos events that start this workflow. Choose from the list, or specify IDs using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
			},
			{
				displayName:
					'An event carries IDs only (for example the conversation and agent). Use the Cevanos node to read the details.',
				name: 'notice',
				type: 'notice',
				default: '',
			},
		],
	};

	methods = {
		loadOptions: {
			async getEvents(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				const response = await cevanosApiRequest.call(this, 'GET', '/v1/webhooks/events');
				const events = (response.data as unknown as WebhookEvent[]) ?? [];
				return events
					.filter((e) => e.emitted_by_this_build)
					.map((e) => ({ name: e.event, value: e.event, description: e.description }))
					.sort((a, b) => a.name.localeCompare(b.name));
			},
		},
	};

	webhookMethods = {
		default: {
			async checkExists(this: IHookFunctions): Promise<boolean> {
				const data = this.getWorkflowStaticData('node');
				if (typeof data.webhookId !== 'string' || typeof data.secret !== 'string') return false;
				const url = this.getNodeWebhookUrl('default') as string;
				const events = this.getNodeParameter('events') as string[];
				const found = (await ownWebhooks(this)).find((w) => w.id === data.webhookId);
				if (found && found.enabled && found.url === url && sameEvents(found.events, events)) {
					return true;
				}
				// Changed or switched off since it was started: replace it.
				if (found) await stop(this, found.id);
				delete data.webhookId;
				delete data.secret;
				return false;
			},

			async create(this: IHookFunctions): Promise<boolean> {
				const data = this.getWorkflowStaticData('node');
				const url = this.getNodeWebhookUrl('default') as string;
				const events = this.getNodeParameter('events') as string[];
				const name = `n8n: ${this.getWorkflow().name ?? 'workflow'}`.slice(0, NAME_LIMIT);
				const body: IDataObject = { name, url, events };
				let attempt = await cevanosApiAttempt.call(this, 'POST', '/v1/webhooks', body, ['409']);
				if (attempt.refused) {
					// A webhook to this URL outlived an earlier activation whose record was lost.
					const leftover = (await ownWebhooks(this)).find((w) => w.url === url);
					if (!leftover) {
						throw new NodeOperationError(
							this.getNode(),
							'Cevanos already sends webhooks to this workflow, from a webhook this API key cannot see. Remove it in Cevanos under Settings > Webhooks, then activate the workflow again.',
						);
					}
					await stop(this, leftover.id);
					attempt = { data: await cevanosApiRequest.call(this, 'POST', '/v1/webhooks', body) };
				}
				const started = (attempt.data as IDataObject).data as IDataObject;
				data.webhookId = started.id as string;
				data.secret = started.secret as string;
				return true;
			},

			async delete(this: IHookFunctions): Promise<boolean> {
				const data = this.getWorkflowStaticData('node');
				if (typeof data.webhookId === 'string') {
					try {
						await stop(this, data.webhookId);
					} catch (error) {
						// Kept, so a later activation or deactivation can find it and stop it.
						this.logger.warn('Cevanos Trigger could not stop its webhook', {
							webhookId: data.webhookId,
							error: (error as Error).message,
						});
						return false;
					}
				}
				delete data.webhookId;
				delete data.secret;
				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const data = this.getWorkflowStaticData('node');
		const request = this.getRequestObject() as unknown as { rawBody?: Buffer };
		const header = this.getHeaderData()['cxops-signature'];
		const genuine = isGenuine(
			typeof data.secret === 'string' ? data.secret : '',
			typeof header === 'string' ? header : undefined,
			request.rawBody,
			Math.floor(Date.now() / 1000),
		);
		if (!genuine) {
			const response = this.getResponseObject();
			response.status(401).json({ error: 'The signature does not match this webhook.' });
			return { noWebhookResponse: true };
		}
		return { workflowData: [this.helpers.returnJsonArray(this.getBodyData())] };
	}
}
