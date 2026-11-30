
require("dotenv").config();

const express = require("express");
const amqp = require("amqplib");

const app = express();

// Konfigurasi aplikasi
const PORT = process.env.PORT || 3001;
const AMQP_URL = process.env.AMQP_URL;
const ORDER_QUEUE = "order";

let connection;
let channel;

// Endpoint untuk memeriksa kesehatan Shipping Service
app.get("/health", (req, res) => {
    res.status(200).json({
        status: "healthy",
        service: "shipping-service"
    });
});

// Menghubungkan Shipping Service ke RabbitMQ
async function connectToQueue() {
    if (!AMQP_URL) {
        throw new Error("AMQP_URL belum dikonfigurasi.");
    }

    connection = await amqp.connect(AMQP_URL);
    channel = await connection.createChannel();

    // Memastikan queue yang sama dengan Order Service tersedia
    await channel.assertQueue(ORDER_QUEUE);

    console.log("Connected to RabbitMQ queue:", ORDER_QUEUE);

    connection.on("error", (error) => {
        console.error("RabbitMQ connection error:", error);
    });

    connection.on("close", () => {
        console.log("RabbitMQ connection closed.");
        channel = null;
    });

    // Menerima pesanan dari RabbitMQ
    await channel.consume(ORDER_QUEUE, (data) => {
        if (!data) return;

        try {
            const order = JSON.parse(data.content.toString());

            console.log("Order received:", order);
            console.log("** Will be shipped soon! **\n");

            // Mengonfirmasi bahwa pesan berhasil diproses
            channel.ack(data);
        } catch (error) {
            console.error("Failed to process order:", error);

            // Tidak mengirim ulang pesan yang formatnya tidak valid
            channel.nack(data, false, false);
        }
    });

    console.log("Waiting for orders...");
}

// Menutup koneksi saat aplikasi dihentikan
async function shutdown(signal, server) {
    console.log(`${signal} received. Shutting down...`);

    await new Promise((resolve) => server.close(resolve));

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
        console.log(`Shipping Service running at port ${PORT}`);
    });

    process.once("SIGINT", () => shutdown("SIGINT", server));
    process.once("SIGTERM", () => shutdown("SIGTERM", server));
}

startServer().catch((error) => {
    console.error("Failed to start Shipping Service:", error);
    process.exit(1);
});
