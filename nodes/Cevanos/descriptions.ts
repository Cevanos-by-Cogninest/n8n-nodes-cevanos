import type { INodeProperties } from 'n8n-workflow';

const UUID = '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';

/** The agent every message and conversation call is about. The key must name it. */
const agent = (resource: string[]): INodeProperties => ({
	displayName: 'Agent',
	name: 'agent',
	type: 'resourceLocator',
	default: { mode: 'list', value: '' },
	required: true,
	description: 'One of the agents this API key may reach',
	modes: [
		{
			displayName: 'From List',
			name: 'list',
			type: 'list',
			typeOptions: { searchListMethod: 'searchAgents', searchable: true },
		},
		{
			displayName: 'ID',
			name: 'id',
			type: 'string',
			placeholder: 'e.g. 01a27f76-bf02-7337-8536-31442664fcd1',
			validation: [
				{ type: 'regex', properties: { regex: UUID, errorMessage: 'Not a valid agent ID' } },
			],
		},
	],
	displayOptions: { show: { resource } },
});

const conversationId = (operation: string[]): INodeProperties => ({
	displayName: 'Conversation ID',
	name: 'conversationId',
	type: 'string',
	required: true,
	default: '',
	placeholder: 'e.g. 2f3067e7-a3d3-485f-b2e7-d9acc0dbfa2e',
	description: 'A conversation of this agent, as returned by Send or Get Many',
	displayOptions: { show: { resource: ['message'], operation } },
});

export const resource: INodeProperties = {
	displayName: 'Resource',
	name: 'resource',
	type: 'options',
	noDataExpression: true,
	options: [
		{ name: 'Agent', value: 'agent' },
		{ name: 'Conversation', value: 'conversation' },
		{ name: 'Message', value: 'message' },
	],
	default: 'message',
};

export const agentOperations: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	displayOptions: { show: { resource: ['agent'] } },
	options: [
		{
			name: 'Get Many',
			value: 'getAll',
			description: 'List the agents this API key may reach',
			action: 'Get many agents',
			routing: {
				request: { method: 'GET', url: '/v1/agents' },
				output: { postReceive: [{ type: 'rootProperty', properties: { property: 'data' } }] },
			},
		},
	],
	default: 'getAll',
};

export const conversationOperations: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	displayOptions: { show: { resource: ['conversation'] } },
	options: [
		{
			name: 'Get Many',
			value: 'getAll',
			description: "List the agent's API conversations, newest first",
			action: 'Get many conversations',
			routing: {
				request: {
					method: 'GET',
					url: '=/v1/agents/{{ toPathSegment($parameter.agent) }}/conversations',
					qs: { limit: '={{ $parameter.returnAll ? 100 : $parameter.limit }}' },
				},
				output: {
					postReceive: [{ type: 'rootProperty', properties: { property: 'data.conversations' } }],
				},
			},
		},
	],
	default: 'getAll',
};

export const conversationFields: INodeProperties[] = [
	agent(['conversation']),
	{
		displayName: 'Return All',
		name: 'returnAll',
		type: 'boolean',
		default: false,
		description: 'Whether to return all results or only up to a given limit',
		displayOptions: { show: { resource: ['conversation'], operation: ['getAll'] } },
		routing: {
			send: { paginate: '={{ $value }}' },
			operations: {
				pagination: {
					type: 'generic',
					properties: {
						continue: '={{ !!$response.body.data.next_cursor }}',
						request: {
							qs: { limit: 100, cursor: '={{ $response.body.data.next_cursor }}' },
						},
					},
				},
			},
		},
	},
	{
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		typeOptions: { minValue: 1, maxValue: 100 },
		default: 50,
		description: 'Max number of results to return',
		displayOptions: {
			show: { resource: ['conversation'], operation: ['getAll'], returnAll: [false] },
		},
	},
];

export const messageOperations: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	displayOptions: { show: { resource: ['message'] } },
	options: [
		{
			name: 'Get Many',
			value: 'getAll',
			description: 'Read one conversation, oldest message first',
			action: 'Get many messages',
			routing: {
				request: {
					method: 'GET',
					url: '=/v1/agents/{{ toPathSegment($parameter.agent) }}/conversations/{{ toPathSegment($parameter.conversationId) }}/messages',
				},
				output: { postReceive: [{ type: 'rootProperty', properties: { property: 'data' } }] },
			},
		},
		{
			name: 'Rate',
			value: 'rate',
			description: "Rate one of the agent's answers, as a customer does on the widget",
			action: 'Rate an answer',
			routing: {
				request: {
					method: 'PATCH',
					url: '=/v1/agents/{{ toPathSegment($parameter.agent) }}/conversations/{{ toPathSegment($parameter.conversationId) }}/messages/{{ toPathSegment($parameter.messageId) }}/feedback',
				},
				output: { postReceive: [{ type: 'rootProperty', properties: { property: 'data' } }] },
			},
		},
		{
			name: 'Send',
			value: 'send',
			description: "Send a customer's message to the agent and get its answer",
			action: 'Send a message',
			routing: {
				request: {
					method: 'POST',
					url: '=/v1/agents/{{ toPathSegment($parameter.agent) }}/chat',
				},
				output: { postReceive: [{ type: 'rootProperty', properties: { property: 'data' } }] },
			},
		},
	],
	default: 'send',
};

export const messageFields: INodeProperties[] = [
	agent(['message']),
	{
		displayName: 'Message',
		name: 'message',
		type: 'string',
		typeOptions: { rows: 3 },
		required: true,
		default: '',
		description: 'What the customer says, up to 8,000 characters',
		displayOptions: { show: { resource: ['message'], operation: ['send'] } },
		routing: { send: { type: 'body', property: 'message' } },
	},
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: { show: { resource: ['message'], operation: ['send'] } },
		options: [
			{
				displayName: 'Conversation ID',
				name: 'conversationId',
				type: 'string',
				default: '',
				description:
					'Continue this conversation. Leave it out to start a new one; the answer carries the new conversation ID.',
				routing: { send: { type: 'body', property: 'conversation_id' } },
			},
		],
	},
	conversationId(['getAll', 'rate']),
	{
		displayName: 'Message ID',
		name: 'messageId',
		type: 'string',
		required: true,
		default: '',
		description: "The agent's answer to rate, as returned by Send or Get Many",
		displayOptions: { show: { resource: ['message'], operation: ['rate'] } },
	},
	{
		displayName: 'Rating',
		name: 'rating',
		type: 'options',
		required: true,
		options: [
			{
				name: 'Helpful',
				value: 'helpful',
				description: 'On the last answer, this also closes the conversation, as on the widget',
			},
			{ name: 'Not Helpful', value: 'not_helpful' },
		],
		default: 'helpful',
		description: 'Rating again replaces the earlier rating',
		displayOptions: { show: { resource: ['message'], operation: ['rate'] } },
		routing: { send: { type: 'body', property: 'rating' } },
	},
];
