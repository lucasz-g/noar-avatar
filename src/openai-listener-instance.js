import { OpenAIAssistant } from './openai-assistant';
const apiKey = import.meta.env.VITE_OPENAI_API_KEY;
const listenerAssistantId = import.meta.env.VITE_LISTENER_ASSISTANT_ID;
export const listenerInstance = new OpenAIAssistant(apiKey);
export async function initializeListener() {
    await listenerInstance.initialize(listenerAssistantId);
}
