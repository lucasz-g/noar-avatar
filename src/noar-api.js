// noar-api.ts
import axios from "axios";
const NOAR_API_URL = "https://noar-api.azurewebsites.net/api/notification/send-slot-to-all";
const NOAR_API_KEY = "a2e7f8c1-9b4d-4e2a-8f3b-7c1d2e9a6b5f-20251022-!@#NoarX$%";
/**
 * Dispara o cheiro correspondente ao código da fragrância no dispositivo MultiScent
 * @param slot - Código da fragrância (1-20)
 * @returns Promise com a resposta da API
 */
export async function triggerFragrance(slot) {
    try {
        console.log(`[Noar API] Disparando fragrância com código: ${slot}`);
        const response = await axios.post(NOAR_API_URL, {}, {
            params: { slot, key: NOAR_API_KEY },
            headers: {
                "Content-Type": "application/json",
            },
        });
        console.log("[Noar API] Status:", response.status);
        console.log("[Noar API] Dados:", response.data);
        return response.status === 200;
    }
    catch (error) {
        if (axios.isAxiosError(error)) {
            console.error("[Noar API] Erro na API:", error.response?.status, error.response?.data);
        }
        else {
            console.error("[Noar API] Erro inesperado:", error);
        }
        return false;
    }
}
