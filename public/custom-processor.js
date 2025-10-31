"use strict";
class CustomProcessor extends AudioWorkletProcessor {
    constructor() {
        super();
    }
    process(inputs) {
        const input = inputs[0];
        if (input.length > 0) {
            const channelData = input[0];
            // envia os dados para a thread principal
            this.port.postMessage(channelData);
        }
        // return true = keep alive
        return true;
    }
}
registerProcessor('custom-processor', CustomProcessor);
