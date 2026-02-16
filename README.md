# AI Playwright Suite

AI Agent-driven Playwright UI testing suite with Glue42 integration for enterprise desktop applications.

## Overview

The AI Playwright Suite is a comprehensive testing platform that leverages artificial intelligence to generate, validate, and execute UI tests for enterprise desktop applications that use Glue42 for inter-application communication. The platform combines the power of Playwright for UI automation with AI-driven test scenario generation and Glue42 integration for testing complex inter-application workflows.

## Features

- **AI-Powered Test Generation**: Automatically generate comprehensive test scenarios from business requirements using AI
- **Glue42 Integration**: Native support for testing Glue42 inter-application communication features
  - Interop method invocation and verification
  - Shared context propagation testing
  - Channel-based data sharing validation
  - Stream-based real-time data flow verification
- **Workflow-Based Testing**: Structure tests around business workflows with multiple stages
- **Real-time Monitoring**: WebSocket-based live feedback during test execution
- **Dry-Run Validation**: Validate test scenarios before execution
- **React-based Dashboard**: Intuitive web interface for scenario management
- **Cucumber Integration**: Support for Behavior Driven Development (BDD) approach

## Architecture

```
┌─────────────────┐    ┌──────────────────┐    ┌─────────────────┐
│   Frontend      │    │   Backend API    │    │   AI Agent      │
│   (React)       │◄──►│   (Express)      │◄──►│   (Ollama)      │
│                 │    │                  │    │                 │
│ - Scenario      │    │ - REST APIs      │    │ - Test scenario │
│   Builder       │    │ - WebSocket      │    │   generation    │
│ - Dashboard     │    │   broadcasting   │    │ - Enhancement   │
│ - Results       │    │ - Data           │    │ - Edge case     │
│   Viewer        │    │   persistence    │    │   detection     │
└─────────────────┘    └──────────────────┘    └─────────────────┘
```

### Key Components

- **Agent Layer**: AI-powered scenario generation and enhancement
- **Cucumber Integration**: BDD-style test execution
- **Data Management**: Referential data loading and scenario storage
- **Executor**: Playwright-based test execution engine
- **Interface**: REST API and WebSocket server
- **Analyzer**: Result analysis and reporting

## Prerequisites

- Node.js 18+ 
- npm
- Ollama (for AI capabilities)
- Playwright-compatible browsers
- Glue42 Gateway (optional, for Glue42 testing)

## Installation

1. Clone the repository:
```bash
git clone <repository-url>
cd ai-playwright-suite
```

2. Install dependencies:
```bash
npm run install:all
```

3. Set up environment variables:
```bash
cp .env.example .env
# Edit .env with your configuration
```

4. Build the application:
```bash
npm run build
```

## Configuration

The application uses a configuration file (`src/config/config.ts`) with the following key settings:

### AI Configuration
- `AI_PROVIDER`: AI provider ('ollama' or 'openai')
- `OLLAMA_URL`: URL for Ollama service (default: http://localhost:11434)
- `AI_MODEL`: Model name (default: 'llama3')
- `AI_TEMPERATURE`: Creativity control (default: 0.4)

### Server Configuration
- `PORT`: Server port (default: 3000)
- `HOST`: Host address (default: localhost)

### Glue42 Configuration
- `GLUE42_GW_URL`: Glue42 Gateway URL (default: ws://localhost:8385)
- `GLUE42_APP_NAME`: Application name in Glue42 (default: 'ai-test-suite')

### Playwright Configuration
- `BASE_URL`: Base URL for tests (default: http://localhost:8080)
- `HEADLESS`: Headless execution (default: true)
- `SLOW_MO`: Slow motion for debugging (default: 500ms)

## Usage

### Running the Application

Start the backend server:
```bash
npm run dev
```

In a separate terminal, start the frontend:
```bash
npm run dev:client
```

Access the dashboard at http://localhost:3000

### Command Line Interface

Generate test scenarios:
```bash
npm run generate
```

Execute dry-run validation:
```bash
npm run test:dry-run
```

Run Playwright tests:
```bash
npm run test
```

### API Endpoints

- `GET /api/scenarios` - List all test scenarios
- `POST /api/scenarios` - Create a new scenario
- `GET /api/scenarios/:id` - Get specific scenario
- `PUT /api/scenarios/:id` - Update scenario
- `DELETE /api/scenarios/:id` - Delete scenario
- `POST /api/scenarios/:id/execute` - Execute a scenario
- `GET /api/workflows` - List available workflows
- `GET /api/data/referential` - Access referential data

WebSocket endpoint: `ws://localhost:3000/ws` for real-time updates

## Project Structure

```
├── client/                     # React frontend
│   ├── src/
│   │   ├── components/         # React components
│   │   ├── hooks/             # Custom hooks
│   │   ├── services/          # API services
│   │   └── types/             # TypeScript types
├── src/                        # Backend source
│   ├── agent/                 # AI agent logic
│   ├── analyzer/              # Result analysis
│   ├── cli/                   # Command line interface
│   ├── config/                # Configuration
│   ├── cucumber/              # Cucumber integration
│   ├── data/                  # Data management
│   ├── executor/              # Test execution
│   ├── glue/                  # Glue42 bridge
│   ├── interface/             # API and server
│   └── workflows/             # Workflow definitions
├── data/                       # Test data and results
│   ├── results/               # Test execution results
│   ├── scenarios/             # Saved scenarios
│   ├── referential/           # Referential data
│   └── workflows/             # Workflow definitions
└── src/tests/generated/       # Generated test files
```

## Workflows

The suite includes several pre-defined enterprise workflows:

- **Market Data**: Test market data distribution across applications
- **Order Entry**: Validate order processing workflows
- **Portfolio Management**: Verify portfolio updates and synchronization
- **Trade Blotter**: Test trade execution and reporting flows

## Testing with Glue42

Glue42 enables seamless inter-application communication in enterprise desktop environments. The AI Playwright Suite provides native support for testing:

- **Interop Method Calls**: Invoke and verify methods across applications
- **Context Sharing**: Validate data propagation through shared contexts
- **Channel Communication**: Test color-coded channel data exchange
- **Stream Management**: Verify real-time data streaming between applications
- **App Lifecycle**: Test application launch, focus, and termination events

## Development

### Adding New Workflows

Workflows are defined in JSON format in the `data/workflows/` directory. Each workflow defines:

- Stages of the business process
- UI elements present at each stage
- Glue42 interactions between applications
- Entry and exit conditions

### Extending AI Capabilities

The AI agent can be customized by modifying:

- `src/agent/scenario-generator.ts` - Main scenario generation logic
- `src/agent/acceptance-criteria.ts` - Acceptance criteria parsing
- `src/agent/types.ts` - Type definitions

### Customizing Test Execution

The test execution engine can be extended by modifying:

- `src/executor/test-executor.ts` - Core execution logic
- `src/cucumber/runner.ts` - Cucumber integration
- `src/cucumber/step-generator.ts` - Step definition generation

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests if applicable
5. Submit a pull request

## License

MIT License - See LICENSE file for details.

## Support

For support, please open an issue in the GitHub repository.