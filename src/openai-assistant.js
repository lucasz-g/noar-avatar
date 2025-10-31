import OpenAI from "openai";
export class OpenAIAssistant {
    constructor(apiKey) {
        Object.defineProperty(this, "client", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: void 0
        });
        Object.defineProperty(this, "assistant", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: void 0
        });
        Object.defineProperty(this, "thread", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: void 0
        });
        Object.defineProperty(this, "isRunning", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: false
        });
        this.client = new OpenAI({ apiKey, dangerouslyAllowBrowser: true });
    }
    async initialize(id) {
        this.assistant = await this.client.beta.assistants.retrieve(id);
        this.thread = await this.client.beta.threads.create();
    }
    async getResponse(userInput) {
        if (!this.thread)
            throw new Error("Thread not initialized");
        if (this.isRunning) {
            console.warn("⚠️ Aguardando run anterior finalizar...");
            return null;
        }
        this.isRunning = true; // 🚀 travar até terminar
        try {
            // 1️⃣ adiciona a mensagem do usuário
            await this.client.beta.threads.messages.create(this.thread.id, {
                role: "user",
                content: userInput,
            });
            // 2️⃣ cria o run
            const run = await this.client.beta.threads.runs.create(this.thread.id, {
                assistant_id: this.assistant.id,
            });
            // 3️⃣ aguarda finalizar
            let runStatus = run;
            while (runStatus.status !== "completed") {
                if (["failed", "cancelled"].includes(runStatus.status)) {
                    throw new Error(`Run failed with status: ${runStatus.status}`);
                }
                await new Promise((resolve) => setTimeout(resolve, 1000));
                runStatus = await this.client.beta.threads.runs.retrieve(this.thread.id, run.id);
            }
            // 4️⃣ pega resposta
            const messages = await this.client.beta.threads.messages.list(this.thread.id);
            const lastMessage = messages.data.find((m) => m.role === "assistant");
            if (lastMessage && "content" in lastMessage) {
                const parts = lastMessage.content;
                const textPart = parts.find((p) => p.type === "text");
                return textPart?.text?.value || null;
            }
            return null;
        }
        finally {
            this.isRunning = false; // ✅ libera novamente
        }
    }
}
