# n8n-nodes-cevanos

This is an n8n community node package. It lets you use [Cevanos](https://cevanos.ai) in your n8n workflows.

Cevanos is a customer-service AI agent platform: an agent answers customers on your channels (website chat, email, WhatsApp, voice and more), reads from and acts in your connected systems, and hands over to your team when it should.

[n8n](https://n8n.io/) is a [fair-code licensed](https://docs.n8n.io/n8n-community-license/) workflow automation platform.

[Installation](#installation)
[Operations](#operations)
[Trigger](#trigger)
[Credentials](#credentials)
[Compatibility](#compatibility)
[Usage](#usage)
[Resources](#resources)
[Version history](#version-history)

## Installation

Follow the [installation guide](https://docs.n8n.io/integrations/community-nodes/installation/) in the n8n community nodes documentation.

## Operations

The **Cevanos** node:

| Resource | Operation | What it does | API key permission |
|---|---|---|---|
| Agent | Get Many | Lists the agents your API key may reach. | any |
| Conversation | Get Many | Lists an agent's API conversations, newest first. | `conversations:read` |
| Message | Send | Sends a customer's message to an agent and returns its answer. Leave out the conversation ID to start a new conversation; pass the returned one to continue it. | `chat` |
| Message | Get Many | Reads one conversation, oldest message first. | `conversations:read` |
| Message | Rate | Rates one of the agent's answers as helpful or not helpful, as a customer does on the chat widget. | `chat` |

The node can also be used as a tool by n8n's AI Agent.

## Trigger

The **Cevanos Trigger** starts a workflow when something happens in Cevanos, for example a conversation is escalated to a person.

- Choose one or more events. The list comes from your Cevanos workspace.
- When you activate the workflow, the trigger registers its webhook with Cevanos; when you deactivate it, the trigger removes the webhook.
- Every delivery is signed. The trigger checks the signature and rejects anything that does not match, or that is more than five minutes old.
- An event carries IDs only (such as the conversation and the agent). Use the Cevanos node to read the details.
- Cevanos sends events only to public `https://` addresses, so the trigger needs an n8n instance reachable over HTTPS (n8n Cloud, or self-hosted n8n with a public HTTPS URL).

## Credentials

You need a Cevanos workspace whose plan includes API access (and webhooks, for the trigger).

1. In Cevanos, open **Settings > API keys** and create a key.
2. Choose the agents the key may reach.
3. Give it the permissions your workflows use:
   - `chat` to send messages and rate answers,
   - `conversations:read` to list and read conversations,
   - `webhooks:manage` for the Cevanos Trigger. Only a member who can manage integrations can use this one; the trigger acts as the member who created the key.
4. Copy the key (it starts with `cvn_sk_`). Cevanos shows it once.
5. In n8n, create a **Cevanos API** credential and paste the key. Leave the Base URL as it is unless Cevanos gave you a different one.

n8n tests the credential by asking Cevanos which workspace and agents the key belongs to.

## Compatibility

Requires n8n 2.46.1 or later. Tested with n8n 3.6.5.

## Usage

- **Answer from another system:** a Webhook or form trigger receives a customer question, the Cevanos node sends it to your agent (Message > Send), and the answer goes back to where the question came from.
- **Follow up on escalations:** the Cevanos Trigger listens for `conversation.escalated`, the Cevanos node reads the conversation (Message > Get Many), and the workflow opens a ticket or posts to your team's chat.

## Resources

- [n8n community nodes documentation](https://docs.n8n.io/integrations/#community-nodes)
- [Cevanos](https://cevanos.ai)

## Version history

### 0.1.0

First release: the Cevanos node (agents, conversations, messages) and the Cevanos Trigger.
