const net = require("net");

const CORE_HOST = "127.0.0.1";
const CORE_PORT = Number(process.env.CORE_PORT || 5555);
const TIMEOUT = 5000;

function sendToCore(commands) {
    return new Promise((resolve, reject) => {
        const socket = new net.Socket();
        let response = "";
        let completed = false;

        const finish = (error, result) => {
            if (completed) return;
            completed = true;
            clearTimeout(timer);
            socket.destroy();

            if (error) reject(error);
            else resolve(result);
        };

        const timer = setTimeout(() => {
            const error = new Error("Core response timeout");
            error.code = "CORE_TIMEOUT";
            finish(error);
        }, TIMEOUT);

        socket.connect(CORE_PORT, CORE_HOST, () => {
            socket.write(commands);
        });

        socket.on("data", (data) => {
            response += data.toString();

            if (response.includes("OK\nOK\nOK\n")) {
                finish(null, response.trim().split("\n"));
            }

            if (response.includes("ERR")) {
                const error = new Error(response.trim());
                error.code = "CORE_REJECTED";
                finish(error);
            }
        });

        socket.on("error", (error) => {
            error.code = "CORE_UNAVAILABLE";
            finish(error);
        });

        socket.on("close", () => {
            if (!completed) {
                const error = new Error("Core closed connection");
                error.code = "CORE_CLOSED";
                finish(error);
            }
        });
    });
}

module.exports = { sendToCore };

