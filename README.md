# 🚀 ResolveAI – Intelligent Multi-Agent Customer Support System

### AI-Powered Customer Support Using LangGraph, Groq LLM, FastAPI & RAG

ResolveAI is an intelligent, AI-powered customer support platform designed to automate customer queries, streamline issue resolution, and improve customer service efficiency using **Agentic AI and Multi-Agent Orchestration**.

Unlike traditional rule-based chatbots, ResolveAI uses specialized AI agents that collaborate to understand customer problems, retrieve relevant information, execute authorized actions, and escalate complex issues to human support teams.

The system combines **Large Language Models (LLMs), LangGraph, Retrieval-Augmented Generation (RAG), and secure backend integrations** to deliver intelligent, contextual, and action-oriented customer support.

---

## 📌 Project Overview

ResolveAI is a multi-agent customer support system that automates common e-commerce support operations such as:

- 📦 Order Tracking
- 💰 Refund Requests
- 🚚 Delivery Status and Delays
- ❌ Order Cancellation Inquiries
- 💳 Payment-Related Issues
- 🎫 Support Ticket Generation
- 🤝 Human Support Escalation
- 📚 Knowledge-Based Customer Assistance

The platform uses a **supervisor-based multi-agent architecture**, where incoming customer queries are classified and routed to specialized agents.

Each agent has access to specific tools and performs tasks within defined security boundaries.

---

## 🎯 Problem Statement

Traditional customer support systems face several challenges:

- Long customer waiting times.
- High workloads for human support representatives.
- Repetitive customer queries.
- Limited capabilities of rule-based chatbots.
- Lack of automated issue resolution.
- Difficulty maintaining conversation context.
- Inefficient escalation processes.
- Security risks when AI systems access customer information.

ResolveAI addresses these challenges by introducing an intelligent multi-agent system capable of understanding customer requests and performing controlled backend operations.

---

## 💡 Proposed Solution

ResolveAI provides an AI-powered customer support experience using multiple specialized agents coordinated through LangGraph.

When a customer submits a query:

1. The customer sends a message through the chat interface.
2. FastAPI authenticates the request using JWT.
3. The LangGraph supervisor identifies the customer’s intent.
4. The request is routed to the appropriate specialist agent.
5. The specialist uses the Groq-hosted LLM to determine the next action.
6. Authorized tools retrieve relevant information or perform supported operations.
7. The system validates permissions and tool results.
8. Unresolved issues can be escalated to human support.
9. Conversation details are stored for continuity.

This enables ResolveAI to go beyond simple conversational responses and perform actual support workflows.

---

# ✨ Key Features

## 🤖 1. Multi-Agent AI Architecture

ResolveAI uses LangGraph to coordinate multiple specialized AI agents.

The architecture includes:

- Supervisor
- Orders Agent
- Refunds Agent
- Escalation Agent

Each agent handles a specific category of customer support requests.

### Supervisor

The supervisor is responsible for:

- Identifying customer intent.
- Routing queries to specialized agents.
- Managing agent handoffs.
- Monitoring workflow execution.
- Handling repeated errors.
- Triggering escalation when necessary.

The current system uses deterministic intent classification for predictable routing.

---

## 📦 2. Orders Agent

The Orders Agent handles customer requests related to:

- Order status
- Order tracking
- Delivery delays
- Shipping information
- Cancellation inquiries
- Order-related policies

### Example

**Customer:**
> Where is my order ORD123?

**Workflow:**

1. Supervisor identifies an order-tracking request.
2. Orders Agent receives the query.
3. Agent calls the `get_order_status` tool.
4. Backend verifies that the customer owns the order.
5. Authorized order information is retrieved.
6. The agent responds using available information.

### Security

Customers cannot access another customer's order information simply by knowing the order ID.

---

## 💰 3. Refunds Agent

The Refunds Agent manages refund-related customer requests.

### Capabilities

- Understand refund requests.
- Retrieve relevant refund policies.
- Check refund eligibility.
- Perform supported refund operations.
- Verify refund tool results.
- Escalate unresolved cases.

### Example

**Customer:**
> I received a damaged product. Can I request a refund?

**Workflow:**

1. Supervisor identifies the refund intent.
2. Refunds Agent receives the request.
3. Agent checks the relevant refund policy.
4. Agent verifies order eligibility.
5. If permitted, the refund tool can be invoked.
6. The agent confirms a refund only when the tool reports success.

### Safety Mechanism

The system prevents the AI from falsely claiming that a refund has been completed.

A refund is considered successful only when the corresponding tool returns a successful result.

**Note:** Refund operations are implemented as simulated support actions.

---

## 🎫 4. Escalation Agent

The Escalation Agent handles requests requiring human assistance.

### Capabilities

- Handle unresolved customer issues.
- Process requests for human support.
- Handle duplicate-payment complaints.
- Create support tickets.
- Assign ticket priorities.
- Record escalation details.

### Example

**Customer:**
> I was charged twice for my order.

The system can route the issue to the Escalation Agent and create a support ticket for further investigation.

### Supported Ticket Priorities

- Low
- Medium
- High

---

## 📚 5. Retrieval-Augmented Generation (RAG)

ResolveAI integrates Retrieval-Augmented Generation to provide responses grounded in available support information.

### Technologies

- ChromaDB
- LangChain
- Knowledge Base
- Vector Similarity Search

### How It Works

1. Customer asks a policy-related question.
2. The agent accesses the knowledge retrieval tool.
3. Relevant information is retrieved from the knowledge base.
4. The retrieved information is provided as context.
5. The AI generates a response based on available evidence.

### Benefits

- Reduces unsupported answers.
- Improves policy-related responses.
- Provides relevant knowledge to specialist agents.
- Supports more reliable customer assistance.

---

## 🔐 6. Secure JWT Authentication

ResolveAI uses JWT-based authentication to protect customer accounts and API endpoints.

### Features

- User registration
- User login
- JWT access tokens
- Protected API endpoints
- Authenticated customer identity
- Role-aware authorization
- Order ownership verification

### Security Example

If a customer attempts to retrieve another customer's order, the backend denies access.

```json
{
  "ok": false,
  "error": {
    "code": "not_authorized",
    "message": "You can only access your own order."
  }
}
```

---

## 🧠 7. Conversation Memory

ResolveAI maintains conversation context using LangGraph checkpointing.

### Features

- Persistent conversation state
- Conversation-specific thread IDs
- Context retention across messages
- Previously identified order IDs
- Agent workflow state tracking

This allows the system to support contextual interactions rather than treating every message as an entirely new conversation.

---

## 🛡️ 8. AI Safety and Guardrails

ResolveAI includes safeguards designed to make agent execution more reliable.

### Implemented Safeguards

- Prompt injection detection
- Intent-based request routing
- Restricted specialist tool access
- Order ownership validation
- Refund confirmation verification
- Workflow iteration limits
- Agent handoff limits
- Tool error handling
- Human escalation mechanisms

These safeguards help prevent unauthorized actions and unsupported claims.

---

# 🛠️ Technology Stack

| Category | Technology |
|----------|------------|
| Programming Language | Python |
| Backend Framework | FastAPI |
| Agent Orchestration | LangGraph |
| LLM Integration | Groq API |
| LLM Framework | LangChain |
| Retrieval System | RAG |
| Vector Database | ChromaDB |
| Relational Database | SQLite |
| ORM | SQLAlchemy |
| Authentication | JWT |
| API Architecture | REST API |
| API Testing | Swagger UI |
| Development Environment | VS Code |
| Version Control | Git & GitHub |

---

# 🏗️ System Architecture

```text
                    ┌─────────────────────┐
                    │       Customer      │
                    │    Web Interface    │
                    └──────────┬──────────┘
                               │
                               ▼
                    ┌─────────────────────┐
                    │    FastAPI Backend  │
                    │   JWT Authentication│
                    └──────────┬──────────┘
                               │
                               ▼
                    ┌─────────────────────┐
                    │ LangGraph Supervisor│
                    │ Intent Classification│
                    └──────────┬──────────┘
                               │
              ┌────────────────┼────────────────┐
              │                │                │
              ▼                ▼                ▼
     ┌────────────────┐ ┌──────────────┐ ┌────────────────┐
     │  Orders Agent  │ │ Refunds Agent│ │Escalation Agent│
     └───────┬────────┘ └──────┬───────┘ └───────┬────────┘
             │                 │                 │
             ▼                 ▼                 ▼
     ┌────────────────┐ ┌──────────────┐ ┌────────────────┐
     │ Order Tracking │ │Refund Tools  │ │ Support Ticket │
     │ Order Database │ │Eligibility   │ │   Generation   │
     └────────────────┘ └──────────────┘ └────────────────┘
              │                │                │
              └────────────────┼────────────────┘
                               │
                               ▼
                    ┌─────────────────────┐
                    │    LangGraph State  │
                    │ Conversation Memory │
                    └──────────┬──────────┘
                               │
                               ▼
                    ┌─────────────────────┐
                    │    API Response     │
                    │       Customer      │
                    └─────────────────────┘
```

### Supporting Components

**Groq LLM**
- Natural language understanding
- Specialist agent reasoning
- Tool selection
- Response generation

**ChromaDB**
- Knowledge storage
- Similarity-based retrieval
- RAG support

**SQLite**
- User information
- Conversations
- Orders
- Support tickets

---

# 📁 Project Structure

The following structure highlights the main backend components.

```text
support-resolution-agent/
│
├── backend/
│   │
│   └── app/
│       │
│       ├── agent/
│       │   ├── multi_agent.py
│       │   ├── state.py
│       │   └── tools.py
│       │
│       ├── api/
│       │   ├── routes/
│       │   │   └── chat.py
│       │   └── deps.py
│       │
│       ├── db/
│       │   ├── database.py
│       │   ├── models.py
│       │   └── repositories.py
│       │
│       ├── rag/
│       │   └── knowledge_base.py
│       │
│       ├── schemas/
│       │   └── chat.py
│       │
│       └── main.py
│
├── .env
├── .env.example
├── README.md
└── ...
```

---

# ⚙️ Installation and Setup

## Prerequisites

Before running the project, ensure you have:

- Python installed
- Git installed
- VS Code or another code editor
- A Groq API key
- Required Python dependencies

---

## Step 1: Clone the Repository

```bash
git clone <YOUR_REPOSITORY_URL>
```

Navigate to the project directory:

```bash
cd support-resolution-agent
```

Replace `<YOUR_REPOSITORY_URL>` with your actual GitHub repository URL.

---

## Step 2: Create a Virtual Environment

```bash
python -m venv .venv
```

### Activate on Windows PowerShell

```powershell
.\.venv\Scripts\Activate.ps1
```

### Activate on Linux/macOS

```bash
source .venv/bin/activate
```

---

## Step 3: Install Dependencies

If the project contains a `requirements.txt` file:

```bash
pip install -r requirements.txt
```

Alternatively, use the dependency manager configured in the repository.

---

## Step 4: Configure Environment Variables

Create a `.env` file in the project root.

If `.env.example` exists, copy it and fill in the required values.

Example:

```env
GROQ_API_KEY=your_groq_api_key

GROQ_MODEL=openai/gpt-oss-120b

AGENT_ARCHITECTURE=multi_agent

JWT_SECRET=replace_with_a_secure_random_secret
```

### Important

- Never upload `.env` to GitHub.
- Never expose your Groq API key.
- Use a strong JWT signing secret.
- Check `.env.example` for additional required settings.
- Verify that the selected Groq model is available to your account.

---

## Step 5: Start the Backend

From the project root, run:

```bash
python -m uvicorn backend.app.main:app --reload
```

The backend should start at:

```text
http://127.0.0.1:8000
```

Expected terminal output:

```text
INFO: Uvicorn running on http://127.0.0.1:8000
INFO: Application startup complete.
```

---

## Step 6: Open Swagger API Documentation

Once the backend starts, visit:

```text
http://127.0.0.1:8000/docs
```

Swagger UI allows you to test the available API endpoints.

---

# 🔌 API Endpoints

## Authentication

The backend provides authentication endpoints for account registration and login.

Examples:

```text
POST /auth/register
POST /auth/login
```

Authentication is required for protected customer operations.

---

## AI Chat

### Endpoint

```http
POST /chat
```

### Example Request

```json
{
  "message": "Where is my order ORD123?"
}
```

### Example Response

```json
{
  "conversation_id": 9,
  "reply": "I can only provide order details when access to the order is authorized."
}
```

The response above is illustrative. Actual responses depend on the customer account, order data, and agent execution.

### Continue an Existing Conversation

```json
{
  "conversation_id": 9,
  "message": "Can you help me with a refund?"
}
```

---

## Health Check

### Endpoint

```http
GET /health
```

Used to check whether the backend is running.

---

# 🧪 Testing and Validation

ResolveAI includes automated tests and supports manual API testing.

### Important Test Scenarios

- User authentication
- Protected endpoint access
- Order ownership verification
- Agent intent classification
- Supervisor routing
- Specialist tool execution
- Refund eligibility validation
- Refund confirmation safeguards
- Prompt injection handling
- Human escalation
- Support ticket generation
- Conversation state persistence

### Manual Testing

Use Swagger UI to:

1. Register a user.
2. Log in.
3. Authorize requests.
4. Submit customer support queries.
5. Verify agent responses.
6. Inspect backend logs.
7. Confirm tool execution results.

---

# 🔒 Security Considerations

ResolveAI uses several security mechanisms.

## Authentication

JWT tokens identify authenticated users.

## Authorization

Order ownership checks prevent unauthorized access.

## Restricted Tool Access

Each specialist receives tools relevant to its responsibilities.

## Prompt Injection Protection

The system detects common attempts to override agent instructions.

## Refund Safety

Refund completion is confirmed only through successful tool results.

## Human Oversight

Unresolved cases can be escalated to human support.

### Note

These safeguards reduce risk but do not guarantee complete protection against all attacks.

Additional security testing is recommended before production deployment.

---

# ⚠️ Current Limitations

ResolveAI is an actively developed project.

Current limitations include:

- Refund actions are simulated.
- Real-world e-commerce integrations are not yet implemented.
- Agent responses depend on LLM availability.
- Some failed tool operations may trigger escalation.
- The streaming chat endpoint currently uses a placeholder response.
- Additional workflow improvements are needed for more consistent final responses.
- Production deployment and monitoring require further validation.

---

# 🚀 Future Enhancements

Planned improvements include:

- Real-time token streaming.
- Advanced agent execution monitoring.
- Improved authorization-aware agent responses.
- Better tool argument validation.
- Dedicated final-response generation node.
- Human support dashboard.
- Enhanced conversation management.
- Real e-commerce platform integrations.
- Email and notification support.
- Advanced analytics dashboard.
- Improved RAG evaluation.
- Agent performance monitoring.
- Deployment using Docker and cloud infrastructure.

---

# 🌟 What Makes ResolveAI Different?

ResolveAI goes beyond traditional AI chatbots by combining:

### 1. Agentic AI

AI agents can select tools and participate in structured workflows.

### 2. Multi-Agent Collaboration

Specialized agents handle different support responsibilities.

### 3. Real Backend Integration

Agents interact with authenticated APIs, databases, and support tools.

### 4. Context-Aware Conversations

LangGraph checkpointing preserves conversation state.

### 5. RAG-Powered Knowledge Retrieval

Agents can access relevant support information rather than relying only on model knowledge.

### 6. Security-Focused Design

Authentication, authorization, restricted tools, and refund safeguards are integrated into the workflow.

### 7. Human-in-the-Loop Escalation

Unresolved cases can be transferred to human support through ticket creation.

---

# 🎯 Project Objectives

The main objectives of ResolveAI are:

- Automate repetitive customer support tasks.
- Reduce manual support workloads.
- Improve customer response efficiency.
- Build reliable multi-agent workflows.
- Integrate LLMs with real backend operations.
- Maintain secure access to customer information.
- Support contextual customer conversations.
- Enable escalation when automation is insufficient.

---

# 📈 Applications

ResolveAI can be adapted for:

- E-commerce customer support
- Online retail platforms
- Order management systems
- Customer service automation
- SaaS helpdesk platforms
- AI-powered support assistants
- Enterprise support workflows

---

# 👨‍💻 Developer

**Arpit Parulkar**

Computer Engineering Student  
AI & Agentic AI Enthusiast  
Full-Stack and AI Developer

### Areas of Interest

- Artificial Intelligence
- Agentic AI
- Multi-Agent Systems
- LangGraph
- Large Language Models
- Backend Development
- AI Automation

---

# ⭐ Support the Project

If you find ResolveAI interesting or useful, consider giving the repository a star!

Contributions, suggestions, and feedback are welcome.

---

## 💬 Final Note

ResolveAI demonstrates how modern AI systems can move beyond basic conversational chatbots to become intelligent, tool-using assistants capable of participating in real customer support workflows.

By combining **LangGraph, Groq LLMs, FastAPI, RAG, secure tool execution, and multi-agent orchestration**, the project explores the practical development of reliable and scalable agentic AI applications.

---

### Built with ❤️ using Python, FastAPI, LangGraph, Groq & Agentic AI.
