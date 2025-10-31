import OpenAI from "openai";

export class OpenAIAssistant {
  private client: OpenAI;
  private assistant: any;

  constructor(apiKey: string) {
    this.client = new OpenAI({ apiKey, dangerouslyAllowBrowser: true });
  }

  async initialize(id: string) {
    this.assistant = await this.client.beta.assistants.retrieve(id);
  }

  async getResponse(userInput: string): Promise<string | null> {
    if (!this.assistant) {
      throw new Error("Assistant not initialized. Call initialize() first.");
    }

    // 🧩 Cria uma thread nova para cada solicitação (sem contexto anterior)
    const thread = await this.client.beta.threads.create();

    // 🗣️ Envia a mensagem do usuário
    await this.client.beta.threads.messages.create(thread.id, {
      role: "user",
      content: userInput,
    });

    // ▶️ Inicia o processamento do assistente
    const run = await this.client.beta.threads.runs.create(thread.id, {
      assistant_id: this.assistant.id,
    });

    // ⏳ Aguarda até que o run termine
    let runStatus = run;
    while (runStatus.status !== "completed") {
      if (["failed", "cancelled"].includes(runStatus.status)) {
        throw new Error(`Run failed with status: ${runStatus.status}`);
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
      runStatus = await this.client.beta.threads.runs.retrieve(thread.id, run.id);
    }

    // 💬 Busca a última mensagem do assistente
    const messages = await this.client.beta.threads.messages.list(thread.id);
    const lastMessage = messages.data.find((m) => m.role === "assistant");
    const parts = (lastMessage?.content as any[]) || [];
    const textPart = parts.find((p) => p.type === "text");

    console.log("🧩 Resposta bruta do Listener:", textPart?.text?.value);
    return textPart?.text?.value?.trim() || null;
  }
}
