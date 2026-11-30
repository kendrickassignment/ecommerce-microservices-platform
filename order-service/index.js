
require("dotenv").config();

const express = require("express");
const amqp = require("amqplib");

const app = express();
app.use(express.json());

// Konfigurasi aplikasi
const PORT = process.env.PORT || 3000;
const AMQP_URL = process.env.AMQP_URL;
const ORDER_QUEUE = "order";

// Menyimpan koneksi dan channel RabbitMQ
let connection;
let channel;

// Menghubungkan Order Service ke RabbitMQ
async function connectToQueue() {
    if (!AMQP_URL) {
        throw new Error("AMQP_URL belum dikonfigurasi.");
    }

    connection = await amqp.connect(AMQP_URL);
    channel = await connection.createChannel();

    // Memastikan queue order tersedia
    await channel.assertQueue(ORDER_QUEUE);

    console.log("Connected to RabbitMQ queue:", ORDER_QUEUE);

    // Menangani error koneksi RabbitMQ
    connection.on("error", (error) => {
        console.error("RabbitMQ connection error:", error);
    });

    connection.on("close", () => {
        console.log("RabbitMQ connection closed.");
        channel = null;
    });
}

// Endpoint untuk menerima pesanan baru
app.post("/order", async (req, res) => {
    const { order } = req.body || {};

    // Memastikan data order tersedia
    if (!order || typeof order !== "object" || Array.isArray(order)) {
        return res.status(400).json({
            message: "Invalid order data."
        });
    }

    // Memastikan RabbitMQ siap menerima pesan
    if (!channel) {
        return res.status(503).json({
            message: "RabbitMQ is not available."
        });
    }

    try {
        // Mengirim data order ke RabbitMQ
        channel.sendToQueue(
            ORDER_QUEUE,
            Buffer.from(JSON.stringify(order))
        );

        console.log("Order successfully created!");

        return res.send(order);
    } catch (error) {
        console.error("Failed to send order:", error);

        return res.status(500).json({
            message: "Failed to create order."
        });
    }
});

// Menutup koneksi saat aplikasi dihentikan
async function shutdown(signal, server) {
    console.log(`${signal} received. Shutting down...`);

    server.close();

    try {
        if (channel) {
            await channel.close();
        }

        if (connection) {
            await connection.close();
        }
    } catch (error) {
        console.error("Error during shutdown:", error);
    }

    process.exit(0);
}

// Menjalankan aplikasi setelah RabbitMQ siap
async function startServer() {
    await connectToQueue();

    const server = app.listen(PORT, () => {
        console.log(`Order Service running at port ${PORT}`);
    });

    process.once("SIGINT", () => shutdown("SIGINT", server));
    process.once("SIGTERM", () => shutdown("SIGTERM", server));
}

startServer().catch((error) => {
    console.error("Failed to start Order Service:", error);
    process.exit(1);
});
