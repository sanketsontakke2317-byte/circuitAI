import 'dotenv/config';
import { checkLlmHealth, LlmConfigError, LlmRequestError } from '../server/llm_client';

async function main() {
  const useMock = process.argv.includes('--mock');
  console.info(`Running LLM health probe (${useMock ? 'mock mode' : 'env mode'})...`);

  try {
    const res = await checkLlmHealth(useMock ? { mockMode: true } : undefined);
    console.info('Health check PASSED');
    console.info('Mode:', res.mode);
    console.info('Model:', res.model);
    console.info('Latency:', `${res.latencyMs}ms`);
    console.info('Raw response:', res.rawText);
  } catch (err) {
    if (err instanceof LlmConfigError) {
      console.error('Configuration error:', err.message);
    } else if (err instanceof LlmRequestError) {
      console.error('LLM request error:', err.message);
      if (err.rawResponse) console.error('Raw response:', err.rawResponse);
    } else {
      console.error('Unexpected error:', err);
    }
    process.exitCode = 1;
  }
}

void main();
