# E-Commerce Microservices Platform

An event-driven e-commerce backend demonstrating asynchronous communication between independently deployable services. The Order Service accepts order events over HTTP and publishes them to RabbitMQ; the Shipping Service consumes those events and acknowledges successful processing.

The project focuses on service boundaries, message-based integration, containerization, and Kubernetes networking.

## Architecture

```mermaid
flowchart LR
    Client[API Client] -->|POST /order| Gateway[Istio Gateway]
    Gateway --> VS[Istio VirtualService]
    VS --> Order[Order Service]
    Order -->|Publish order message| Queue[(RabbitMQ: order)]
    Queue -->|Consume message| Shipping[Shipping Service]
    Shipping -->|ACK / NACK| Queue
```

### Services

| Component | Responsibility | Port |
|---|---|---:|
| Order Service | Validates incoming order payloads and publishes messages to RabbitMQ | 3000 |
| RabbitMQ | Decouples order intake from downstream processing through the `order` queue | 5672 |
| Shipping Service | Consumes order messages, logs the received order, and acknowledges processing | 3001 |
| Istio Gateway | Exposes the HTTP entry point into the Kubernetes service mesh | 80 |

## Event flow

1. A client sends an HTTP `POST /order` request through the Istio ingress gateway.
2. The Order Service validates that the request contains an `order` object.
3. The Order Service serializes the order object as JSON and publishes it to the RabbitMQ `order` queue.
4. The Shipping Service consumes the message and parses the JSON payload.
5. On successful processing, the consumer acknowledges the message. If parsing/processing fails, it negatively acknowledges the message without requeueing.

This is an asynchronous hand-off: the HTTP request is handled by the Order Service, while the Shipping Service processes the queued message independently.

## Technology stack

- Node.js and Express
- RabbitMQ and AMQP via `amqplib`
- Docker container images
- Kubernetes
- Istio Gateway and VirtualService
- GitHub Container Registry (GHCR)

## Repository structure

```text
.
├── order-service/
│   ├── Dockerfile
│   ├── index.js
│   ├── package.json
│   └── package-lock.json
├── shipping-service/
│   ├── Dockerfile
│   ├── index.js
│   ├── package.json
│   └── package-lock.json
├── k8s/
│   ├── istio.yaml
│   ├── rabbitmq.yaml
│   └── services.yaml
└── README.md
```

## Run locally

Each service requires an `AMQP_URL` environment variable pointing to a reachable RabbitMQ instance. The Order Service defaults to port `3000`; the Shipping Service defaults to port `3001`.

Install dependencies in each service directory:

```bash
cd order-service
npm ci
AMQP_URL=amqp://localhost:5672 npm start
```

In a second terminal:

```bash
cd shipping-service
npm ci
AMQP_URL=amqp://localhost:5672 npm start
```

Start RabbitMQ separately before launching the services. On Windows PowerShell, set the variable with `$env:AMQP_URL = "amqp://localhost:5672"` before running `npm start`.

## API

**Endpoint:** `POST /order`

**Request body example:**

```json
{
  "order": {
    "orderId": "ORD-1001",
    "items": [
      {
        "productId": "SKU-001",
        "quantity": 2
      }
    ]
  }
}
```

The service accepts an object under the `order` property and publishes that object to RabbitMQ. The example fields illustrate a possible payload; the service does not enforce a detailed order schema.

Example using curl:

```bash
curl -X POST http://localhost:8080/order \\
  -H "Content-Type: application/json" \\
  -d '{"order":{"orderId":"ORD-1001","items":[{"productId":"SKU-001","quantity":2}]}}'
```

A successful request returns the submitted order object. Invalid order payloads receive HTTP `400`; an unavailable RabbitMQ channel returns HTTP `503`.

The Shipping Service also exposes `GET /health` on port `3001`.

## Container images

Published images:

- `ghcr.io/kendrickassignment/order-service:1.0`
- `ghcr.io/kendrickassignment/shipping-service:1.0`

The Kubernetes service manifests reference these GHCR images.

## Kubernetes deployment

The `k8s/` directory contains the deployment resources for RabbitMQ, both application services, and Istio ingress routing.

Apply the manifests to a Kubernetes cluster with the required Istio installation:

```bash
kubectl apply -f k8s/rabbitmq.yaml
kubectl apply -f k8s/services.yaml
kubectl apply -f k8s/istio.yaml
```

The Istio VirtualService routes the `/order` path through the `a433-gateway` to the Order Service on port `3000`. The manifests use the `a433-microservices` namespace.

> The deployment was exercised on Minikube with Istio. A successful end-to-end check sent an order through the gateway and verified that the Shipping Service logged the consumed order.

### Runtime verification: Shipping Service

The following Kubernetes log output shows the Shipping Service consuming order messages from RabbitMQ and logging the received order payloads.

![Shipping Service Kubernetes logs](docs/images/shipping-service-logs.png)

*Runtime evidence captured with `kubectl logs deployment/shipping-service -n a433-microservices --tail=30`.*

## Engineering decisions

- **Asynchronous boundary:** RabbitMQ prevents the Order Service from needing to call the Shipping Service directly.
- **Independent services:** Order intake and shipping-event consumption run as separate Node.js services and containers.
- **Explicit message acknowledgement:** the consumer acknowledges successfully handled messages and rejects malformed messages without requeueing.
- **Ingress routing:** Istio Gateway and VirtualService provide a defined HTTP entry point and route for the Order Service.
- **Container registry:** versioned service images are published to GHCR and referenced by Kubernetes manifests.

## Kubernetes runtime verification

The screenshot below shows the Shipping Service consuming order messages from RabbitMQ in the `a433-microservices` namespace. The log output confirms that order payloads reached the consumer during the Minikube test.

![Shipping Service Kubernetes logs](images/shipping-service-logs.png)

## Scope and production considerations

This repository demonstrates a working learning/portfolio implementation, not a production-hardened commerce system.

Current implementation limitations:

- Orders are not persisted in a database; the service publishes messages and returns the submitted payload.
- The Shipping Service demonstrates message consumption and logging, not a real carrier integration or shipment lifecycle.
- Failed messages are negatively acknowledged without requeueing; a dead-letter exchange/queue and retry policy are not configured.
- Idempotency, durable business-state tracking, authentication/authorization, and detailed observability are not implemented.
- Automated test suites and CI/CD pipelines are not included.

Potential next steps for a production-oriented evolution include durable order storage, schema validation, idempotent consumers, retry and dead-letter policies, secrets management, security controls, automated integration tests, and deployment automation.

## Learning project context

This portfolio repository presents the implementation in a consolidated, recruiter-friendly structure. The original Dicoding fork is retained separately as the course-work repository:

- [Original implementation fork](https://github.com/kendrickassignment/a433-microservices)
- [Dicoding starter repository](https://github.com/dicodingacademy/a433-microservices)
