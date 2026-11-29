# Alagou

[![CI](https://github.com/CaueFer/alagou/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/CaueFer/alagou/actions/workflows/ci.yml)
[![Backend coverage](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/CaueFer/alagou/badges/backend-coverage.json&cacheSeconds=300)](https://github.com/CaueFer/alagou/actions/workflows/ci.yml)
[![Frontend coverage](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/CaueFer/alagou/badges/frontend-coverage.json&cacheSeconds=300)](https://github.com/CaueFer/alagou/actions/workflows/ci.yml)

Plataforma de crowdsourcing geoespacial de alagamentos para Joinville, SC. Funciona como um "Waze de alagamentos": o cidadão reporta pontos alagados em tempo real e o mapa mostra o estado das vias por severidade, complementado por dados oficiais de chuva, vazão de rios, maré e Defesa Civil. O app é público e não exige login.

## Funcionalidades

* Mapa interativo com alertas ativos e zonas classificadas a partir de dados oficiais
* Relatos de alagamento com foto, confirmação coletiva e "Pista Limpa"
* Câmeras de trânsito ao vivo
* Avisos da Defesa Civil e feed unificado de alertas recentes
* Notificações push por proximidade, clima e emergência
* Painel administrativo com métricas, status da API e saúde dos agendadores

## Stack

| Camada | Tecnologias |
|---|---|
| Frontend (`app/`) | React 19, Vite, TailwindCSS v4, react-leaflet, PWA |
| Backend (`api/`) | Spring Boot 3, Java 21, Spring Security (JWT), RabbitMQ |
| Dados | PostgreSQL 16 + PostGIS, Flyway |
| Qualidade | JUnit 5 + JaCoCo, Vitest + Testing Library, oxlint |

## Início rápido

```bash
docker compose up -d                      # PostgreSQL + PostGIS e RabbitMQ
cd api && mvn spring-boot:run             # API em http://localhost:8080
cd app && npm install && npm run dev      # App em http://localhost:5173
```

O passo a passo completo, incluindo variáveis de ambiente, está no [Guia do Desenvolvedor](README.dev.md).

## Testes e cobertura

| Projeto | Comando | Cobertura mínima |
|---|---|---|
| Backend | `cd api && mvn verify` | 95% de linhas, 90% de branches (JaCoCo, falha o build abaixo disso) |
| Frontend | `cd app && npm run test:coverage` | 95% de linhas, funções e branches (Vitest, falha abaixo disso) |

O CI roda os dois projetos a cada pull request. A cada push na `main`, os badges de cobertura acima são atualizados automaticamente pelo próprio CI.

## Documentação

* [Guia do Desenvolvedor](README.dev.md): sobre o projeto e como rodar localmente
* [RFC do Projeto](README.RFC.md): visão de produto, engenharia de requisitos, arquitetura e planejamento completo
* [Especificação por módulo](dev-docs/modulos/index.md) e [por fluxo de UI](dev-docs/fluxos/index.md)
