# Cifra

Jogo de times para jogar na mesma sala, **cada um no seu celular**. De 4 a 16 pessoas, em dois times
(Vermelho e Amarelo).

Jogue em https://igorcruzf.github.io/cifra/ — faz parte da [Igoteca](https://igorcruzf.github.io/).

1. Cada time tem 4 palavras secretas, numeradas de 1 a 4, que só ele vê no celular.
2. Toda rodada, uma pessoa de cada time é o cifrador: recebe um código de 3 números (tipo 3 · 1 · 4) e
   escreve 3 pistas, uma por número, ligadas ao sentido da palavra.
3. As pistas aparecem para todo mundo. O time do cifrador tenta acertar o código; a partir da 2ª
   rodada, o outro time tenta interceptar.
4. Interceptou: ficha de interceptação. Errou o próprio código: ficha de falha. 2 interceptações
   vencem; 2 falhas perdem. Até 8 rodadas; empate vai para pontos e, se precisar, para adivinhar as
   palavras do outro time.

A sala usa a biblioteca de salas da Igoteca (`vendor/salas.js`): a partida é um log de eventos que
todo celular aplica com as mesmas regras (`game.js`). Fechou a aba? Abre de novo e volta para a sala.
As palavras (`palavras.js`) são as mesmas do Sem Eco.

Inspirado na mecânica de Decrypto; nome, visual, textos e palavras são próprios.

```
npm start        # http://localhost:3000
npm test
```
