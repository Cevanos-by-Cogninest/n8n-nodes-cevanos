import type {
	IDataObject,
	IExecuteFunctions,
	IHookFunctions,
	IHttpRequestMethods,
	IHttpRequestOptions,
	ILoadOptionsFunctions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';

type CevanosContext = IExecuteFunctions | IHookFunctions | ILoadOptionsFunctions;

/** The credential's base URL without trailing slashes, so paths can start with `/`. */
export async function cevanosBaseUrl(this: CevanosContext): Promise<string> {
	const credentials = await this.getCredentials<{ baseUrl: string }>('cevanosApi');
	return credentials.baseUrl.replace(/\/+$/, '');
}

/** One call to the Cevanos API with the node's key. A refusal keeps the API's own
 * `error.code` and `error.message`, so the user sees why, not just the status. */
export async function cevanosApiRequest(
	this: CevanosContext,
	method: IHttpRequestMethods,
	path: string,
	body?: IDataObject,
): Promise<IDataObject> {
	const options: IHttpRequestOptions = {
		method,
		url: `${await cevanosBaseUrl.call(this)}${path}`,
		json: true,
	};
	if (body !== undefined) options.body = body;
	try {
		return (await this.helpers.httpRequestWithAuthentication.call(
			this,
			'cevanosApi',
			options,
		)) as IDataObject;
	} catch (error) {
		const refusal = refusalOf(error);
		if (refusal === undefined) throw new NodeApiError(this.getNode(), error as JsonObject);
		// A fresh error: n8n hands back an already-wrapped one unchanged, which would
		// keep its generic status text instead of Cevanos's reason.
		const httpCode = statusOf(error);
		const description = `Cevanos error code: ${refusal.code}`;
		throw new NodeApiError(
			this.getNode(),
			{ message: refusal.message, description, httpCode: httpCode ?? null } as JsonObject,
			{ message: refusal.message, description, httpCode },
		);
	}
}

/** Like `cevanosApiRequest`, but a refusal with one of the `expected` statuses is
 * returned as `{ refused }` instead of thrown; anything else still throws. */
export async function cevanosApiAttempt(
	this: CevanosContext,
	method: IHttpRequestMethods,
	path: string,
	body: IDataObject | undefined,
	expected: string[],
): Promise<{ data?: IDataObject; refused?: string }> {
	try {
		return { data: await cevanosApiRequest.call(this, method, path, body) };
	} catch (error) {
		const status = statusOf(error);
		if (status !== undefined && expected.includes(status)) return { refused: status };
		throw new NodeApiError(this.getNode(), error as JsonObject);
	}
}

/** The HTTP status of a failed call, as a string, or `undefined` when there was none. */
export function statusOf(error: unknown): string | undefined {
	const e = error as {
		httpCode?: string | number;
		response?: { status?: number; statusCode?: number };
		cause?: { response?: { status?: number } };
	};
	const status =
		e?.httpCode ?? e?.response?.status ?? e?.response?.statusCode ?? e?.cause?.response?.status;
	return status === undefined || status === null ? undefined : String(status);
}

/** Cevanos's `{"error": {code, message}}`, wherever n8n's request helper left the body. */
function refusalOf(error: unknown): { code: string; message: string } | undefined {
	const e = error as {
		context?: { data?: unknown };
		response?: { body?: unknown; data?: unknown };
		cause?: { response?: { data?: unknown } };
	};
	const body =
		e?.context?.data ?? e?.response?.body ?? e?.response?.data ?? e?.cause?.response?.data;
	const refusal = (body as { error?: { code?: unknown; message?: unknown } } | undefined)?.error;
	if (typeof refusal?.code === 'string' && typeof refusal?.message === 'string') {
		return { code: refusal.code, message: refusal.message };
	}
	return undefined;
}
