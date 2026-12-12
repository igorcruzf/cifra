// Palavras-chave da Cifra: substantivos comuns, fáceis de dar pista (mesma base do Sem Eco).
// Pode editar à vontade: uma palavra por item, sem espaços é o ideal.

(function (root) {
  const raw = `
abacaxi abelha abismo abraço açúcar adega advogado aeroporto agenda agulha
aniversário anel antena apito aquário aranha árvore asa astronauta atleta
avião avó azeite bailarina baleia balão banana bandeira banheira barba
barco barraca batata bateria baú bebê beijo bengala berço biblioteca
bicicleta bigode bilhete biscoito boca bola bolo bombeiro boné borboleta
borracha bota botão braço brinco bruxa bússola cabelo cabra cachoeira
cachorro cadeado cadeira café caixa calendário cama camelo caminhão camisa
campainha canela caneta canguru cantor capacete careca carimbo carnaval carro
carta carteiro casamento castelo cavalo caverna cebola cenoura cerveja chapéu
chave chiclete chinelo chocolate chuva chuveiro cidade cigarra cinema circo
cobra coelho cofre cogumelo colher cometa computador coração coroa corrida
cozinha cratera crocodilo cruz dado dança dente deserto detetive
diamante dicionário dinheiro dinossauro diploma disco doutor dragão ducha
eclipse elefante elevador envelope escada escola escorpião escova esgrima
espada espelho esponja esqueleto estátua estrada estrela fada faca falcão
farmácia farol fazenda febre feijão feira festa fígado filme fita flauta
flecha flor floresta fogão fogo foguete folha fone fonte formiga forno
fotografia fralda futebol galinha garfo garrafa gato gaveta geladeira gelo
gênio girafa girassol globo goiaba golfinho gorila gravata gripe guarda-chuva
guitarra harpa helicóptero hipopótamo horta hospital hotel igreja ilha
ímã inverno janela jardim jacaré jaula joaninha joelho jornal
jogo junho lâmpada lagarta lago lagosta lápis laranja lareira leão
leite lençol lenha lenço livro lixo lobo lua lupa luva maçã
macaco madeira mala mamão mapa máquina mar marido marte martelo
máscara medalha médico mel melancia mesa metrô microfone milho mochila
moeda montanha morango mosquito motor moto múmia museu música navio
neve ninho noiva nuvem oceano óculos olho ônibus orelha ouro
ovelha ovo padaria palhaço palito panela pão papagaio parafuso paraquedas
parque passaporte pato pavão pé pedra peixe pena pente pepino
pera perfume periquito pescador piano picolé pijama pilha pimenta pinguim
pipa pipoca pirata piscina pizza planeta pneu polícia polvo pombo
ponte porco porta praia prefeito presente princesa professor pulga pulseira
queijo rádio raio rainha raposa rato rede régua relógio remédio
revista rio robô roda rolha rosa sabão sacola saci salada
sanduíche sapato sapo satélite saudade semáforo serpente sereia sino sofá
sol soldado sombra sopa sorvete submarino tambor tapete tartaruga teatro
teclado telefone telescópio tempestade tênis terremoto tesoura tigre tijolo tinta
toalha tomate torneira torre trator travesseiro trem trevo tubarão tucano
uva vaca vampiro varal vassoura vela vento verão vestido
viagem vidro violão vulcão xadrez xícara zebra zoológico ambulância âncora
arco-íris bambu barriga baterista bicho-preguiça bigorna bloco bode bonde caju
camarão canoa capivara caracol carrossel cartola caubói cegonha cerca chaleira
chimarrão cinto coco colchão colete cometa coruja creme cuíca
dama dedal dominó esquilo farinha ferro feriado fivela fósforo
frevo fubá gaiola gaivota galo garçom gigante gol gramado granizo
iate iglu jabuti jangada joia juiz laço lanterna leque limão
lontra maestro mágico manga mangueira maracujá maré mel mergulho milionário
moinho mosteiro naufrágio novela ogro onça orquestra paçoca palmeira pandeiro
pantufa papel paraíso passarinho pastel patins pedágio pegada peteca piloto
pincel pirâmide placa poço pôr-do-sol porta-voz pudim quadro quiabo radar
rapadura recreio rei relâmpago repolho rinoceronte sabiá samba saxofone seringa
sorriso tapioca tatu telhado tenda tesouro tobogã tocha trampolim trapézio
travessa tribunal trigo trombeta trono tsunami urso urubu vacina vagalume
vaqueiro velejador vitamina vovô zangão zumbi alface algema almofada amendoim
apartamento arroz assobio atum avestruz bacia balança baralho barata batom
berimbau bexiga boneca boneco brigadeiro buzina cabide cacto caderno calçada
calculadora caminhada canudo capoeira caramujo cartaz casca cereja
chafariz churrasco ciclone cimento clarinete cobertor cola colmeia cometa concha
cotovelo coxinha cupim dentista despertador esquimó estetoscópio fantasma feitiço fermento
ferradura figo formatura framboesa funil galáxia gangorra gemada gincana goleiro
gorro grilo hambúrguer hino ímã inseto jacarandá jaqueta jiboia kiwi
ladrão lagartixa lama lantejoula lava lesma letreiro maquiagem marionete mascote
meia melão mergulhador milkshake minhoca mosaico muralha nadador nariz neblina
orvalho palácio pantera parada pássaro peruca pétala pião pimentão pinheiro
pirulito planta poltrona pomar pulmão quadrilha quintal rabo radiador
raquete receita redação relva roleta saia salsicha selo serrote sinuca
skate tamanco tanque taça tatuagem tecido tecla tigela tinteiro tiara
toca torrada trança travessão tremoço trufa unicórnio unha vaga-lume velocípede
vespa vinho violino vitrine vitória xampu zíper
`;

  const words = [...new Set(raw.split(/\s+/).map((w) => w.trim()).filter(Boolean))];
  if (typeof module !== 'undefined' && module.exports) module.exports = words;
  else root.CIFRA_PALAVRAS = words;
})(typeof window !== 'undefined' ? window : globalThis);
