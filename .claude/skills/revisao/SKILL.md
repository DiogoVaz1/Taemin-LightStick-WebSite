---
name: revisao
description: Revisão completa antes de um merge para main no LightStickWaves. Corre tools/check.js e os agentes security-reviewer e mobile-ux-reviewer sobre as alterações do branch atual e junta tudo num relatório. Usar quando o utilizador escrever /revisao, pedir uma revisão antes do merge, ou antes de fazer merge de um branch para main.
---

# Revisão antes do merge

Segue estes passos por ordem.

## 1. Confirmar o que vai ser revisto

```bash
git branch --show-current
git diff --stat main...HEAD
git status -s
```

Se o branch atual for `main` ou não houver alterações em relação a `main`, diz isso e para.

## 2. Verificações automáticas

```bash
node tools/check.js
```

Se der erros (código de saída 1), corrige-os primeiro: são regras do `CLAUDE.md` que não têm discussão. Volta a correr até dar "✓ Tudo certo". Os avisos (⚠) lê-os e decide caso a caso.

## 3. Agentes de revisão

Lança os dois agentes **ao mesmo tempo** (duas chamadas do Agent na mesma mensagem), cada um com uma frase sobre o que o branch faz:

- `security-reviewer`
- `mobile-ux-reviewer`

Se o branch só mexe em texto ou CSS, o de segurança pode ser dispensado. Se só mexe em lógica sem interface (por exemplo regras ou dados), o de telemóvel pode ser dispensado. Diz qual saltaste e porquê.

## 4. Verificar o que os agentes dizem

Os agentes podem enganar-se. Antes de reportares um problema, abre o `ficheiro:linha` e confirma. Descarta o que não se confirma.

## 5. Relatório para o utilizador

Em português de Portugal:

1. **Verificações automáticas:** resultado do `tools/check.js`.
2. **Problemas confirmados**, do mais grave para o menos grave, com `ficheiro:linha` e a correção proposta.
3. **Regras do Firestore** a colar na consola, se alguma mudou (o utilizador cola-as, tu não tens acesso).
4. **O que ficou por testar** (por exemplo: precisa de sessão iniciada ou de um lightstick ligado).

Não corrijas nada nem faças merge sem o utilizador pedir. O merge para `main` só acontece com aprovação explícita.
