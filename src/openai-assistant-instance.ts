// openai-assistant-instance.ts
import { OpenAIAssistant } from './openai-assistant';

const apiKey = import.meta.env.VITE_OPENAI_API_KEY;
const assistantId = import.meta.env.VITE_ASSISTANT_ID;

export const assistantInstance = new OpenAIAssistant(apiKey);

export async function initializeAssistant() {
  await assistantInstance.initialize(assistantId);
}