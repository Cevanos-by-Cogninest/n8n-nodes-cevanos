import type {
	ILoadOptionsFunctions,
	INodeListSearchResult,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { NodeConnectionTypes } from 'n8n-workflow';

import { cevanosApiRequest } from '../shared/transport';
import {
	agentOperations,
	conversationFields,
	conversationOperations,
	messageFields,
	messageOperations,
	resource,
} from './descriptions';

interface Agent {
	id: string;
	name: string;
	state: string;
}

export class Cevanos implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Cevanos',
		name: 'cevanos',
		icon: { light: 'file:../../icons/cevanos.svg', dark: 'file:../../icons/cevanos.dark.svg' },
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Talk to your Cevanos customer-service agents and read their conversations',
		defaults: { name: 'Cevanos' },
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'cevanosApi', required: true }],
		requestDefaults: {
			baseURL: '={{$credentials.baseUrl.replace(new RegExp("/+$"), "")}}',
			headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
		},
		properties: [
			resource,
			agentOperations,
			conversationOperations,
			messageOperations,
			...conversationFields,
			...messageFields,
		],
	};

	methods = {
		listSearch: {
			async searchAgents(
				this: ILoadOptionsFunctions,
				filter?: string,
			): Promise<INodeListSearchResult> {
				const response = await cevanosApiRequest.call(this, 'GET', '/v1/agents');
				const wanted = (filter ?? '').trim().toLowerCase();
				const agents = (response.data as unknown as Agent[]) ?? [];
				return {
					results: agents
						.filter((a) => wanted === '' || a.name.toLowerCase().includes(wanted))
						.map((a) => ({ name: `${a.name} (${a.state})`, value: a.id })),
				};
			},
		},
	};
}
