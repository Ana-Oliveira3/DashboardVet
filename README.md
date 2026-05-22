# PetManager Pro

Sistema administrativo em React para gestao de animais, prontuario, estoque,
agenda, custos, relatorios e auditoria.

## Rodar o projeto

Em um terminal:

```bash
npm run api
```

Em outro terminal:

```bash
npm run dev
```

A API local salva os dados em `server/data/petmanager.json`. Se a API estiver
offline, o frontend usa `LocalStorage` como fallback.

## Acessos de demonstracao

| Perfil | E-mail | Senha |
|---|---|---|
| Administrador | admin@petmanager.com | admin123 |
| Veterinario | vet@petmanager.com | vet123 |
| Estoque | estoque@petmanager.com | estoque123 |
| Recepcao | recepcao@petmanager.com | recepcao123 |
| Financeiro | financeiro@petmanager.com | financeiro123 |

## Modulos

- Login com permissoes por perfil.
- CRUD de animais.
- CRUD de medicamentos e lotes.
- Prontuario com atendimentos, tratamentos, vacinas e dosagem por peso.
- Baixa automatica de estoque ao aplicar medicamento.
- Bloqueio de vacina zerada, vencida ou indisponivel.
- Agenda com validacoes operacionais.
- Custos mensais por animal.
- Relatorios CSV e impressao pelo navegador.
- Auditoria das operacoes importantes.
- Maquina de estados para impedir adocao com pendencias clinicas.

## Verificacao

```bash
npm run lint
npm run build
```
