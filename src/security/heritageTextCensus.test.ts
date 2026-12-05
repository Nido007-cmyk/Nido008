/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Guarda del texto heredado (resto de F-01, barrido de tests de la
 * Fase B): las líneas de prosa y de nombre de caso que esta batería
 * heredó por el fork se reescribieron en voz de la casa; esta guarda
 * impide que vuelvan. Lleva como dato la huella sha256 de cada línea
 * reescrita ya normalizada (recortada, 30+ caracteres): la huella no
 * reproduce el texto expulsado, así que la guarda no lo reintroduce.
 * Las líneas nombradas y no reescritas (dato literal, SQL y cadenas
 * espejo de producción, corpus de casos y la directiva estándar de
 * TypeScript) entran como excepciones por huella y por fichero, con
 * su clase escrita: una excepción nueva exige su asiento. Límite
 * declarado: la guarda caza la vuelta literal de las líneas del
 * censo de cierre; la prosa nueva que nunca estuvo en el censo la
 * cubre el contraste de cada porte, no esta batería. Este fichero
 * se excluye a sí mismo del barrido: guarda las listas como dato.
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..");
const SRC = join(ROOT, "src");
const SELF = join(HERE, "heritageTextCensus.test.ts");

// [huella, fichero del censo, clase] de cada línea reescrita.
const FORBIDDEN: Array<[string, string, string]> = [
  ["8f3bae1ddeb3c3254fcbbf2764f0e95fea2dd9b23f1afb48754f0c1c2c8886fe", "src/rag/pure.test.ts", "nombre"],
  ["4c529954a6a2e6fccfbb18fb09400b5103414ece8b35be9b1a7136403cbe4a47", "src/rag/pure.test.ts", "nombre"],
  ["78767de2ecdaf84aea1c52b033b4aaba3eafcfd22bab0199f325e86ce7c6bbd9", "src/rag/pure.test.ts", "nombre"],
  ["a880c6d1d08142cd0eddf4925e1dccad3b4b4f2f114970d1217f2715a7790930", "src/rag/pure.test.ts", "nombre"],
  ["a4c1340b5a0343e4ca554c0ad6f3bb01cae2234944f62ec6793841b325905e97", "src/rag/pure.test.ts", "nombre"],
  ["c426884e5ac7cae43d4b232b3d87573a899e6dc94067c59ba06989de22383699", "src/rag/pure.test.ts", "nombre"],
  ["231bc2d809787331ecc907ca5cb16f87c8be3c472390c6f264ba4d371bd2ce20", "src/rag/pure.test.ts", "P"],
  ["65df541f6ec31d061b2a258dca24662b122c26164a559ea7bfd61fdde0085c8d", "src/rag/pure.test.ts", "P"],
  ["34f5ed26ed81534dfba4383102b1d106d319e0d7861d40b226034a18d8624179", "src/rag/pure.test.ts", "P"],
  ["c2c3102cee2527c9666bf6f3f100a45fa30e0747802530686ab1505782bda501", "src/rag/pure.test.ts", "P"],
  ["68de331f5761decaf954a0c690bb15ab25f8e39d9c3987f05fcd73e18b5f16a9", "src/rag/pure.test.ts", "P"],
  ["12ca92768d8afef04fcdd764687fe74e23c162b57007585492427b20ae724bb0", "src/rag/pure.test.ts", "P"],
  ["de9d0b03534e898c5edc87e9320578a0a59cf4a8779dfa49dfc67194675e1b77", "src/rag/pure.test.ts", "nombre"],
  ["ddc7526cbd7f25f35a86f9ba4cea7e91afb5b0a6e159d68fe9c3725f966dcde1", "src/rag/pure.test.ts", "nombre"],
  ["74db56ec69179741f6a38a3cf7208722376424e6abeaf418783b70445200a19e", "src/rag/pure.test.ts", "nombre"],
  ["027c8f169797c802fd271ad13556a29d3c839dae1ea117b683000e12bc0c8a19", "src/rag/pure.test.ts", "nombre"],
  ["299e1c0423707ecde16d7e87268aafa897aa0d8f0f362bfb68ee4e414b259cdb", "src/rag/pure.test.ts", "nombre"],
  ["4e9f4a3605efd7581ba8469123c83edd2d18ec81e0886b79c12bd03666bd47e1", "src/rag/pure.test.ts", "nombre"],
  ["be36a08a77fd9d3e5afe82a25b9f56bbb4e712a781230292d8319650ff0f91c2", "src/rag/pure.test.ts", "P"],
  ["b5b5c73fe508d3a0e7642f1cf1dc5966b36b7bc99994b3162a8179369c26e867", "src/rag/pure.test.ts", "P"],
  ["308d5ff5ea6fb5587eb4c3b7e3c6d8babc86b07b9064610ea7126e8b25cea7e2", "src/rag/pure.test.ts", "nombre"],
  ["d3439298c9cf85978e8375c36db1f414cfe07889bbd5c92765aa621a52814558", "src/rag/pure.test.ts", "nombre"],
  ["6cc248176f77e148364d67df050ab8c57790641e0273a8b63f54a679a61d62ae", "src/rag/pure.test.ts", "nombre"],
  ["add4ad37ec980da86c99a90881dd871e74db4728917deceac3393ebf5cf4a442", "src/rag/pure.test.ts", "P"],
  ["395a3e40d365150b19747d4b9e16e768e29ce179db701fe81e30088f3798eed6", "src/rag/pure.test.ts", "P"],
  ["d1c175a4f0abad3adceeea1edac93675cb72312707840b67e3195d7a76fd6981", "src/rag/pure.test.ts", "P"],
  ["4b6318b494014d43f51f340374a70cfa96137bc17b8c31238125f7356c003456", "src/rag/pure.test.ts", "P"],
  ["8763700de9a6f03607bdb03e64e936fb3d8048a37190b302a87ad848de1ea8b6", "src/rag/pure.test.ts", "P"],
  ["e46dbee6d14f0ffe4c711d50205cecb1f0b0ffd2f250e9a3d5f85320fc1b4689", "src/rag/pure.test.ts", "P"],
  ["ada62a51c60b1ad31d3d184c27844279beb779fdb3eb80f34aa1811b544e665f", "src/rag/pure.test.ts", "P"],
  ["24dd1320cf46042c21aeef9f6288c70b2ca17de55d86e7bfc09196a17254fc7f", "src/rag/pure.test.ts", "P"],
  ["c816a5624619729bb9c11ed98394b6027f9802602953522add7b9177e5d52bbd", "src/rag/pure.test.ts", "nombre"],
  ["c80ec5a9040ed21f0445a089b595abe9cc8153c7907946ec030992801f531fdd", "src/rag/pure.test.ts", "P"],
  ["fb5a3ed9549c5928ac085d65f1567b18ffa03aae02cb208c40d30369df8236cf", "src/rag/pure.test.ts", "P"],
  ["6624cc575a097026958cbf7ef6b9408ee7c2870b7f8c5ba811bd00173013b45f", "src/rag/pure.test.ts", "P"],
  ["dd63415b49344baf22d9604605f860239a21691d5fc67d9b655eb6cad372482e", "src/rag/pure.test.ts", "nombre"],
  ["fb0f6be487b05d7b7a053ca7bfe9917adc1e853d8c359bf6a01244bcb49d5c7e", "src/rag/pure.test.ts", "nombre"],
  ["3011bbd4472f6b84759fbba5ccd4cc61ac9f8482fed38fa14d1ca8bb74a08bb0", "src/rag/pure.test.ts", "nombre"],
  ["a880c6d1d08142cd0eddf4925e1dccad3b4b4f2f114970d1217f2715a7790930", "src/rag/pure.test.ts", "nombre"],
  ["953809d51c57a3863823bfab4caa8c5f43e821f047b13847d860b4c4dcc05c10", "src/rag/pure.test.ts", "nombre"],
  ["1f53a7a5b7243dc297d2bdf870aa96ccf60a874314af44013ae2f7a343321ac1", "src/rag/pure.test.ts", "nombre"],
  ["b9751c4679e131476e09675afa90caf557ed0ac0e3f9dfcb1b2f298bb6be40ca", "src/rag/pure.test.ts", "nombre"],
  ["dafe2472e2be8aea8df9d0a5ef866d447adb2f391d195bd96c090e2215f7ac6d", "src/routing/executor.test.ts", "P"],
  ["911011f9ecff67cf99898ce252884a3b5f7afced58a11316faaf66bc2c659b39", "src/routing/executor.test.ts", "P"],
  ["136cd6e39d366af1045a7daf3f5825963366e25947907a62e25c47ee071b407c", "src/routing/executor.test.ts", "P"],
  ["f14854e0a6cf797e1a0be4ea46381127ec2a948c06607f3b709c1dc0aa76940f", "src/routing/executor.test.ts", "P"],
  ["3a504d66c9bb8c43589b1f9c8abadc8abae46052c936a078ed8d811d2a3c2b92", "src/routing/executor.test.ts", "nombre"],
  ["b102deaee07aa5a42eb95a040601ff922a1d9fc7944a907272f321ded7058ca2", "src/routing/executor.test.ts", "nombre"],
  ["3d7a06f9a93b45c052887bdc2235109dde42d3415d881bbf1b474a7f1322cf80", "src/routing/executor.test.ts", "P"],
  ["ad32efd7b15e4cafea39fc97e09315b7519219fb1cdd0ac4e7eb619a5190fcb9", "src/routing/executor.test.ts", "nombre"],
  ["4fec8d72667e230e371ebc16b165ba52176e246ba5f6dde4494921c354048bf1", "src/routing/executor.test.ts", "nombre"],
  ["242d4b33872e79cf4947b2d06d6c2ccc5e96a4df795d030934f185a808650f48", "src/routing/executor.test.ts", "nombre"],
  ["84f28a16d22f6ab062d9ab1e6bc3ff71bb6700f343fe99ad7e9689db1ae9bf4c", "src/routing/executor.test.ts", "P"],
  ["f3020eaabf644e8bdb21beddfad8fae34fce3011915acdeffe8d9e832073f138", "src/routing/executor.test.ts", "P"],
  ["e58275ccab54049105cabbf83cc896935b38f64a2d2b6a213a064a2e3e3ebef8", "src/routing/executor.test.ts", "P"],
  ["90b8f636a5c9ac963e5e4ac7be4db48c85ea3e6c70f72051dd744336073ce7a1", "src/routing/executor.test.ts", "P"],
  ["294a0874c3b0af74f260f8a9256af4cb74889bf69bfe30ca47ce6e93ce3d4dec", "src/routing/executor.test.ts", "P"],
  ["f8bce7f538164d34f287878aa6da141a9cf85b104d0c98c19f77112c13f46a93", "src/routing/executor.test.ts", "P"],
  ["52cf474029f4209647360a8b42d6403d2f62a8b75d7c7ed482567eb1a0e98030", "src/routing/executor.test.ts", "P"],
  ["16c409e5c0c6c051eb2130249a524c394d9891fab9902c50c0ee12a2d66662ca", "src/routing/executor.test.ts", "P"],
  ["33522042fb5880ed28d247037d78c21bfe5746072dfd25efb0d85c621603574b", "src/routing/executor.test.ts", "nombre"],
  ["aae69a270c1d23e1eabcfddc861fe00ccf12694f8e2e8124aaeaf4f8e8942f4b", "src/routing/executor.test.ts", "nombre"],
  ["b864b683fff0451b32ed12a4f650699a084bc15ffd82aa8d03c33dbd7c239408", "src/routing/executor.test.ts", "nombre"],
  ["bdaf6345d3856e9997d6df10701159af26484a7653830751a3a0ddd50d41fe51", "src/routing/executor.test.ts", "nombre"],
  ["b45d9a49b2ccf5ac4c5e26134e61fc23e928fa33343886eda51e18941bbcf18b", "src/routing/executor.test.ts", "P"],
  ["39d3a54bcf2a617597c9858a5fbd083009418deaf857f4124f8ceb37756a3e0c", "src/routing/executor.test.ts", "nombre"],
  ["1850de6ce858617c6740940fd634b4d5cc196f4e7b35bf7a27686061e0df7f5b", "src/routing/executor.test.ts", "nombre"],
  ["c4badaf393ccfda05be895985f745ed3248c48be624253c65c02c52d9d71a5e1", "src/routing/executor.test.ts", "nombre"],
  ["0dbf2f2bca9fcdb34cda3b9c818eb72ea0ff70e3b61238f88a1de14753c10097", "src/routing/executor.test.ts", "nombre"],
  ["55b6df58a224f669b9ed692b8eb42cff110b1446b28ed6ff2d85e55d89625c64", "src/routing/executor.test.ts", "nombre"],
  ["4dde521182e2ee9f6b4e83c36529639f5f728e8f38f503bdba08fa3d37b9ca99", "src/routing/executor.test.ts", "P"],
  ["c4d905790957e30f639929be1de675c3f43ff24adbb45effb25bca9a3b622f94", "src/routing/executor.test.ts", "P"],
  ["b485a093776bf0c5fe82a478483f130635f5286d8d34e9401e121494eda87b65", "src/routing/executor.test.ts", "P"],
  ["69707ef3bdbcec2108b1aa9a8ce81462ec127fda3ceb304ff7cbfdd9bdc66c18", "src/routing/executor.test.ts", "P"],
  ["9ec500a3bb28a14377b444a61b6336f29ec65fb6cf9e6c71ae3e72ce3ac92935", "src/routing/executor.test.ts", "nombre"],
  ["6bbadafcb42f696fb63c601dc5728ad8409216dd17591eb360088fb14fe94f13", "src/routing/executor.test.ts", "nombre"],
  ["f03609fe0e02b879b101b0d4f74a7319768e2a4a0e7d7bda5a152f77de10b24e", "src/routing/executor.test.ts", "nombre"],
  ["c0372ac9bf578afc1f90919c65673f72571e2b5b21afd86f44b3888495e18c89", "src/routing/executor.test.ts", "nombre"],
  ["4d29498df077618d289c12c67bec64b93a7cd488005c14f09d18247702e53b07", "src/routing/executor.test.ts", "nombre"],
  ["a53dfeb5e8c0994437e417750405f7c232b69e8debfa1600a9737c676f295a13", "src/routing/executor.test.ts", "nombre"],
  ["c93d30f6fb2e4c32f7dd6745e4c70bb749ffdcefa2b0aab1816f71536d97205f", "src/routing/executor.test.ts", "P"],
  ["43258ec72a1ea30401bc9466425da25569552d8c7a0718c37c8b081946e6656f", "src/routing/executor.test.ts", "P"],
  ["c9a6f540cd543c4700c4064e627f5a00ccb6baee3e2a2dfc630b7684bcd2f015", "src/routing/executor.test.ts", "P"],
  ["27c1c3332b8fd3ce3ace02f81ff6c56ad6105cd07fdd8dd352d4b0a7cca9338f", "src/routing/executor.test.ts", "P"],
  ["913d6d69ad06fc3b7a93db5d3ba7fc710bab6f5baa67c3a9ab2fba6888619a81", "src/routing/executor.test.ts", "nombre"],
  ["8fe5aa272430499351668d58ab184c948c5862c15b808a80a450560dc3910eec", "src/routing/executor.test.ts", "nombre"],
  ["14b91c5d31b3b81c4af95639d43ba98897189bf976b46b7d54eb162004328792", "src/routing/executor.test.ts", "nombre"],
  ["4480eee9fffc105b895c4cbdb4c81a8c9918423a279398ffe7dc8bd0b758a619", "src/routing/executor.test.ts", "nombre"],
  ["c57a1042284d2b537927a4422d8b9e909af94cd03a908d54a7fd31ff79356a91", "src/routing/executor.test.ts", "nombre"],
  ["ca456ea4c37ec1e76fae5fa09a6ac5b6ebc3212b1e3fedb8aeeb3d67fb5c8a3d", "src/routing/executor.test.ts", "nombre"],
  ["93d91d6138147545d5771690239d23efcfc127744e038a66eeace681fb5cd5d6", "src/routing/classify.test.ts", "nombre"],
  ["925a710749caa928967f4a0b7fea80c5fb75c308c15a33ad27ef6f656c63d02b", "src/routing/classify.test.ts", "nombre"],
  ["14f1d0c72ce5c2a6b5244ab6520816dff8b8bfbfdf5982f713d80639fd346927", "src/routing/classify.test.ts", "nombre"],
  ["b5ef2b2a0e7bc0259e90d57566952bcf6b755c7c7f7e1497b0653284241acb81", "src/routing/classify.test.ts", "P"],
  ["e717bc1e57374905c8b00dad723f16e9423f1898ce1a6e95bd549bf6a18c16ca", "src/routing/classify.test.ts", "P"],
  ["70accb9824d2a04a17859aa6f34b5b49402529bba44a6f0dc5e1e87cf61d3b69", "src/routing/classify.test.ts", "P"],
  ["e87792f22ae8e42245e8ca67ff638c45b4c82f1742bce8a40e7e9e0082e2281b", "src/routing/classify.test.ts", "P"],
  ["8fd9bead2b1d34611f25fcb3ef64ddff5e205fdb6a06b481893d07677ef65c8b", "src/routing/classify.test.ts", "P"],
  ["329745364a073265eea3caea571b6c379e8259909c00670d3c6de08271e53181", "src/routing/classify.test.ts", "P"],
  ["e79fbbf815aa3be555c4d3de92f2dbe00b66a7067c1b3b844be49602fde0b1b5", "src/routing/classify.test.ts", "nombre"],
  ["abf86137b7790d4eefd477a5d2a78a06a1f3756ed7c79f05a393d683f1b577c2", "src/routing/classify.test.ts", "nombre"],
  ["dc51fb003ef1dd1f34f38d5e52d654fb15202ba2b637d959a696b9a0df5e86a0", "src/routing/classify.test.ts", "P"],
  ["1adae46a41514170488debe8dd8e3892b43aeb226ffa4602ba577ecdb2852575", "src/routing/classify.test.ts", "P"],
  ["4a4f0576ba336131ab9a05de3bb481fd4aee6f6926119259ff25c170eeeda91a", "src/routing/classify.test.ts", "P"],
  ["f285f0ebe97f248e0b6f78b9406d14311c21db6e2fb43934e045c4524d1bdd1e", "src/routing/classify.test.ts", "P"],
  ["8b204ad932d614bf4b83f2f481ae35dcff56817e3f8ebb1848d51dc1036e57bc", "src/routing/classify.test.ts", "P"],
  ["b1fc1f80540ce800f2922b4e489f7e2d289cd49d8d2f4ba6ab002612d7c717af", "src/routing/classify.test.ts", "P"],
  ["eb4245f16e12ee13b10fc739a13cd10b678b6fb7c533a4d3edfd6593daf18faa", "src/routing/classify.test.ts", "P"],
  ["654367bf025fe7d8e114583e293974a8b81e7a7bee448c8978bc8479a5fa158c", "src/routing/classify.test.ts", "P"],
  ["235edb58d25b01d496469ae25fc1063d3e709d4b9ed71b8583abdd71ed7653d2", "src/routing/classify.test.ts", "nombre"],
  ["4e2a1c5338ecc4ed58dfb467f5d7caa638b9add6d86d8a9e7fd56448734c0bde", "src/routing/classify.test.ts", "nombre"],
  ["ffbc50a9fdff72f4b79628c45ccf57b45a54ceaeb98e26c2760b4c034a9455da", "src/routing/classify.test.ts", "nombre"],
  ["68e4d42c977048f0094155835a1033be8aad97e442d6eb859db9041739a7cea6", "src/routing/classify.test.ts", "P"],
  ["8a71f082e6e43e93c9eed487631308fc45eb97dce4f04219e682c22f53d39242", "src/routing/classify.test.ts", "P"],
  ["8790f6caab0402b01ae7de9ffd232c3b9d0af2bf9ea7e32aaad99fd9c3f1efb8", "src/routing/classify.test.ts", "P"],
  ["bca0bf6c66a4cf9535a3e70a16da035efb5be560cfe356534171a3593de2f63c", "src/routing/classify.test.ts", "nombre"],
  ["99fb36d4108d2020ee6f2e7c2736dab72806d67b0b8a2d6ab80abf99e847c44c", "src/routing/classify.test.ts", "nombre"],
  ["3fb00825c2d7ef66ec74951ba9ee99ac6f2362e12210026eba5fa7e2b012aa19", "src/routing/classify.test.ts", "nombre"],
  ["256e397354234401ef9faadba14f5ba47cc9a4e7d7ae726f4a6bf1987320d818", "src/routing/classify.test.ts", "P"],
  ["22db623f474667212decdf2f659f4ad9333375d915e37a6cd4fb54a67b928745", "src/routing/classify.test.ts", "P"],
  ["7949b5e38cbf24b8dba912dbc4aeb6b4ce1d548a26ff493351335f758745447b", "src/routing/classify.test.ts", "P"],
  ["65ea8ebae9ace6bd3489345c5b4027e27007eca9cf52e6310676cc7b1dac7ec2", "src/routing/classify.test.ts", "nombre"],
  ["b02e9a1c0a76d3c32d39869046576a6fbd7529a24776c74945dc207a0abfd885", "src/rag/retrieve.lexical.test.ts", "P"],
  ["acc4a6c93debe11efd146916c08d701ec92d15b9e275279c91c93977ff4d5040", "src/rag/retrieve.lexical.test.ts", "P"],
  ["82dfd423844587081817383537c7430cccd2dc6827a38c105f8730be351c6601", "src/rag/retrieve.lexical.test.ts", "P"],
  ["4120501cfbf2c7be0d1ad9974a3445676464184866ce02486fcbea4b6c420e18", "src/rag/retrieve.lexical.test.ts", "P"],
  ["dcd271fea324d8ee9fc6e74645a2ad94405c3eda10caebbf8340edb08646c436", "src/rag/retrieve.lexical.test.ts", "P"],
  ["29a689cef31fc658abb3633420072466fba8b493a1274fbc8f54bd8c9c57b811", "src/rag/retrieve.lexical.test.ts", "P"],
  ["879b9b2c79e14666ccb1c3ceb12224559358142300e38ba9b7574f8bc653aeb4", "src/rag/retrieve.lexical.test.ts", "P"],
  ["bf60f7739777440c62267205574622b1a3a3262021c7897c0e8c06571779ec07", "src/rag/retrieve.lexical.test.ts", "nombre"],
  ["452522f79a84d4ec57b341872eb450a5d0e878f773879c2428fff115d309bab7", "src/rag/retrieve.lexical.test.ts", "nombre"],
  ["ffc70df14e0e0142d4a6824532e41d7541c0d313a01cc432422d7f10ad685534", "src/rag/retrieve.lexical.test.ts", "nombre"],
  ["ba02f8d2b0de35cf56ded38ff2517948469c889c4d880b8a1c3e06127c6710ac", "src/rag/retrieve.lexical.test.ts", "nombre"],
  ["543e69a60c4a1595e6bbf4af3a1c7c1350193566111fb792cc185e9dac8db815", "src/rag/retrieve.lexical.test.ts", "nombre"],
  ["d2a453f52d8e708008b0d5000fa5514627d2006b32d6f2c911386f9758812374", "src/rag/retrieve.lexical.test.ts", "nombre"],
  ["0333503ed8bdc1dfe4145cdc8cb500ca26f33f344169cfd37d917fe4689dee3a", "src/rag/retrieve.lexical.test.ts", "nombre"],
  ["2d7a6f57b4d7b0b081a82bd7bf967a7c8aaec81a1df235587c8cebac870e128c", "src/rag/retrieve.lexical.test.ts", "nombre"],
  ["0ffc1b82b3c38eda17efb1e775b40153545ab0f6b3b09036f8926ee53fe23e81", "src/rag/retrieve.lexical.test.ts", "nombre"],
  ["299de272fe907ad3a80491123f70937c9a04b2785149c09c49527572e7307a47", "src/rag/retrieve.lexical.test.ts", "nombre"],
  ["82b1f5e85288b7c542fe14e680113b9d24957bdced8ed6179357f93699cf716d", "src/rag/retrieve.lexical.test.ts", "nombre"],
  ["57088c129c6f35fa6217e1e5fdd91fa43acf5e1ae40b99f10e1b885646c19157", "src/rag/retrieve.lexical.test.ts", "nombre"],
  ["0116c190dfbcb539d7161d14f62c813a8597846b975f9f7b0560708727a89d74", "src/rag/retrieve.lexical.test.ts", "nombre"],
  ["37240af5139c572e7fbd24c9b47e2c782442501306fcac01d18c9c4d7371725b", "src/rag/retrieve.lexical.test.ts", "nombre"],
  ["fe695d076d1dfa66b4e288e5864b44c5c42c3dd4f3d574d5db36a13dd8387b24", "src/rag/retrieve.lexical.test.ts", "nombre"],
  ["94caec3a0c1f621c5b3b8cab5a62be93c6e4c64470276db458c7b84c39dd3c94", "src/rag/retrieve.lexical.test.ts", "nombre"],
  ["0d291a848ae7e3e496aca821c5083544dac04752248d11f5743558272af8695d", "src/rag/retrieve.relevance.test.ts", "P"],
  ["3b88da7daaa83e4787912c07a89aca8fcf3eaecf6ee6112009736144a405bb6a", "src/rag/retrieve.relevance.test.ts", "P"],
  ["d4adbee1342ede521aae05a8ab158ac9cf200b655cb3b9a1375d3052dcee65d0", "src/rag/retrieve.relevance.test.ts", "P"],
  ["0b66f15bc3941e4b0af1f20fc6566ef4de8ea0c94b62f727e5a2134afec453ac", "src/rag/retrieve.relevance.test.ts", "P"],
  ["89025a3452831319daae7c7f947e4fda4e964d2ab1818b2d34854d9a12120eea", "src/rag/retrieve.relevance.test.ts", "P"],
  ["e1fa25b55d2d6bb92ab2484b888ad3ca237619920b9496cc07b2757892ac67d3", "src/rag/retrieve.relevance.test.ts", "P"],
  ["676ada3a81b91c2d54d86cc53e86c5cc2158182f24a8c49bf53516460cbad020", "src/rag/retrieve.relevance.test.ts", "P"],
  ["16ade3102a9dad48c1e7f02657240b9394dd537182bfe5b260f54208724fb5c6", "src/rag/retrieve.relevance.test.ts", "P"],
  ["060b5f520bd98e8bf08c053b08955fe844fd6f1a57f7b29af7f636731a3f62df", "src/rag/retrieve.relevance.test.ts", "P"],
  ["d19e077848e88506edba4afe712e2887770cb80ceb39d4760d8a47436753d786", "src/rag/retrieve.relevance.test.ts", "P"],
  ["5af02bcf9ae1fd60656fbd6ce4d0a645a3b77feacdac9522266b5407a70f4fcf", "src/rag/retrieve.relevance.test.ts", "P"],
  ["aa2107e0e6aa654ccaabec0e529fa9c9c8614c639fcdbf7845d2d7c9dac971c9", "src/rag/retrieve.relevance.test.ts", "P"],
  ["9c4ad4f81ae522d72519b818d2c9ed60fb584053b69e5f1227fbf2f0b3552575", "src/rag/retrieve.relevance.test.ts", "nombre"],
  ["fe41ac87c5a362a575b885910fb85abea9da4532b6ed21d55e114cdfc64ccaf3", "src/rag/retrieve.relevance.test.ts", "nombre"],
  ["da55dd2bf78b3a8e7f928ce4c6eef4411c71b6c7455f87897ee2243f669b64a2", "src/rag/retrieve.relevance.test.ts", "P"],
  ["ef624b50e5e7d853114c3ba1f07bcd307ab01159cd5da9e722315ee1373d1619", "src/rag/retrieve.relevance.test.ts", "P"],
  ["849206c22a3b766c7baa583916565ba9001a79723f39fad2b0b43eb11327ad08", "src/rag/retrieve.relevance.test.ts", "P"],
  ["679e448153891950fe92ba0710ca2ce17dfe7ec15b16c5e1dc9c0ba2ce101ebe", "src/rag/retrieve.relevance.test.ts", "P"],
  ["4849816e7cf5e7e12e4f9166157f57e1e819e466892356fefc89fcf46bece97d", "src/rag/retrieve.relevance.test.ts", "nombre"],
  ["a646310bed207343c8363db1699c435a79e3a095f9f6df8871fbfcb17345a24c", "src/rag/retrieve.relevance.test.ts", "P"],
  ["1c5308acd43c91fc27becb4880cfedcede67b6e0c1f9855caa18d63ff98a6139", "src/rag/retrieve.relevance.test.ts", "P"],
  ["ff6b49da9c78bce9aad04170731b491c5deae8c215d862a64ea6c702c5a62ca4", "src/rag/retrieve.relevance.test.ts", "P"],
  ["fd2a4c6334d826f7c3629b5c313d0c59bc1e054112d6b52f82c540be98ec94bf", "src/rag/retrieve.relevance.test.ts", "nombre"],
  ["53b39ff5f319ef3edb815c11d3e111e576b7da027b407f3ff42902b0ee2b081e", "src/rag/retrieve.relevance.test.ts", "P"],
  ["0b2676d403d1bfc38380ecce9ec8130546ae8a07c0bc093e1cd658f137f2cbc2", "src/rag/retrieve.relevance.test.ts", "P"],
  ["7f3c67df126e084f674cbf6f84a216dd18e4906f0e4e06ee34d8d6364e31323d", "src/rag/retrieve.relevance.test.ts", "P"],
  ["aa30f99109a09cc6709e51e1e6eb1e82d8d680b5b5229d70ae17350b535591cd", "src/rag/retrieve.relevance.test.ts", "P"],
  ["84aa6fc45db45c3bac10510dc5717472bfb7f3492eae93053032821ba054f7a0", "src/rag/retrieve.relevance.test.ts", "nombre"],
  ["9e824f4bec9f32bf8815e7aea9442163280e14da54022e48349fad8870a8db14", "src/rag/retrieve.relevance.test.ts", "P"],
  ["398028526d83e160a8c27a3d1fc7da627e59ba8f30a548a91d5dc801e994fc38", "src/rag/retrieve.relevance.test.ts", "P"],
  ["f05ed197f314611d314f244e806c52ac4cb6fcf4c241edf7c2411fe47addb0cb", "src/rag/retrieve.relevance.test.ts", "P"],
  ["db601fb8c24222e7540f8e646c007c86e033be31bad739a4a6be294784b3a95e", "src/rag/retrieve.relevance.test.ts", "nombre"],
  ["7577476b954c418e1ef33be72d87d1612aa1dddc32365ecd2209c95f0a8e82d0", "src/rag/retrieve.relevance.test.ts", "nombre"],
  ["156d5b42e2a5886863f28622b751acc8628c0de36a5a0339ad2ad30b64f4cdc7", "src/rag/retrieve.relevance.test.ts", "nombre"],
  ["d8b2d06956b4025454ca4d8906e7813922b72bd3fbb1006e9ad41d64ee7c1704", "src/rag/retrieve.relevance.test.ts", "nombre"],
  ["627aefae922cba54c25edfd771a29d53812657a8992bf20c554eeca609843296", "src/rag/retrieve.relevance.test.ts", "nombre"],
  ["52d2454ec2cb4cf3c0a9e436596fc0933459f9ff7b4996e47f9ca4afef2bd64b", "src/routing/router.test.ts", "nombre"],
  ["4037f81982a389f47a05503554b499f6805860892b76785ea585c495027e3128", "src/routing/router.test.ts", "nombre"],
  ["899d3c4be1cbb0f7d7986f0681292bd88521426eac400197379876afed637910", "src/routing/router.test.ts", "nombre"],
  ["1da2b866e5eac9fc9f1d09db07c893f9ebf7cabdb964d8cdbf1e63779b3ec695", "src/routing/router.test.ts", "nombre"],
  ["989a4ace8d5998f59d0468a2c516e3a8ddc40dc6f91fd864353a11780826d29d", "src/routing/router.test.ts", "nombre"],
  ["c48a6210a6cc0abb9711592b220cb6782461bf894e5ed7c566ef35914ba5dc89", "src/routing/router.test.ts", "nombre"],
  ["88f54d6640e835e0cb1f1f17aac275dae713743c60bfeb23fd91fb140bc36f5f", "src/routing/router.test.ts", "nombre"],
  ["9462a9f34dfb4eebf2baebf4fd249c1ad31d58c3ed939ca8badd065da860c7e1", "src/routing/router.test.ts", "nombre"],
  ["342eb2af11b9dab5d2b20fc6bbe60b173e0b5a1b867d6955d43934f31df73029", "src/routing/router.test.ts", "P"],
  ["4adf35c8e9fd1ffd58c3b2fd2e7ecc33ddaf601ae8f2f02ced9af8181581772a", "src/routing/router.test.ts", "P"],
  ["ee6aa9672ae97cb544c082ac703031b2701e24b2048990a0ff45dfeaee1d87ee", "src/routing/router.test.ts", "P"],
  ["3b1217b11f66ca5e2903013b69e4a6303d10c1eec4edeccdb12ec497d714c2b5", "src/routing/router.test.ts", "P"],
  ["38ef3ec35b296210db639b4d32a7bdb71930b96943ad1baa222167ee323f2ed8", "src/routing/router.test.ts", "P"],
  ["da818cf7b3ebf7e1eab387783b766b1f3b39e597544142df27e16c98f053158f", "src/routing/router.test.ts", "nombre"],
  ["82eea67a580f4e6ba3173bfc213a601649371f15a1e1a45ba8faa3e7f626e683", "src/routing/router.test.ts", "nombre"],
  ["4b38f3156f404894cd70cb3d300093af5550aeb4e16963c2e35f651841d2ba47", "src/routing/router.test.ts", "nombre"],
  ["299d7f7c0a78d1a1697af8da681f0adffc5ebb11197752a7a3a8eeaf61140b6d", "src/routing/router.test.ts", "nombre"],
  ["a59e188d18bed9a82ee31e55235f2283deecab9774c5821d1d64fe16c9329b22", "src/routing/router.test.ts", "nombre"],
  ["43b88ad04e9c94330b1d3d5bdf7e7bcc0ff69ba6d76507f694e22ac6507fbcc8", "src/routing/router.test.ts", "nombre"],
  ["200277a55f0ae231b5ba1da24107c161dc58b89c1b0f5cb8df81d1e92bb2f529", "src/routing/router.test.ts", "nombre"],
  ["3405fbb9177ddba8ddfe45230fcc50687e18c110794aea4138cb0637e989cfb9", "src/routing/router.test.ts", "nombre"],
  ["1b845fac2ab888e526a7c028fb194322c8e3755084b2f2e9cc07c30426c801c4", "src/routing/router.test.ts", "nombre"],
  ["21f8cd8f73d78d67cd8e0bd322e5be72901764e3c9b0f884de3a36b792b7735e", "src/routing/router.test.ts", "nombre"],
  ["f10827f0cf442c2a412870a334f41bf786c38a08678d80f08ac8763e901488fa", "src/routing/router.test.ts", "nombre"],
  ["7f24bd017a6c8cd87e83c3e432232b72e32c2fbee0107c280c81a54ed83be974", "src/routing/router.test.ts", "nombre"],
  ["4d20de7bc952c2aeac96fdb3c568108c8d687a1f85d2e9893ef547ef5b02915a", "src/rag/__fixtures__/contextReserveFit.fixture.ts", "P"],
  ["2696472c049551eb715f21967a0921a477a0cfec0abd916a8b510be9cb017662", "src/rag/__fixtures__/contextReserveFit.fixture.ts", "P"],
  ["8aeb67ec4676cc882293558ace7f56fbac38eef4bae07e22839dc99008f708ac", "src/rag/__fixtures__/contextReserveFit.fixture.ts", "P"],
  ["f423883851998907fce513d043645ab089bb6ae34f6bc4119819816fe60b5617", "src/rag/__fixtures__/contextReserveFit.fixture.ts", "P"],
  ["2a703baa7d998a3c5dffa0b6b66ce7d14e6e9e1ed51b26a8944eec15ead3cae1", "src/rag/__fixtures__/contextReserveFit.fixture.ts", "P"],
  ["5c83e9f816fefb2e8cecf8265dc4e9241b8a43e9e453f5619f9a4143ba6cb323", "src/routing/profiles.test.ts", "nombre"],
  ["dc94d92bb68d2f4c96e4cc986fd9229b59a22a1bba3fe2c7e8fef62599fb46d8", "src/routing/profiles.test.ts", "nombre"],
  ["bf5c27ed443ad39166b0bce42d4cf832b635c47fa6874eab6d61e7d5f6605102", "src/routing/profiles.test.ts", "nombre"],
  ["8c39ec240da25e345bd5d7d5d23061b5ae05e8d17531881644118616076570c7", "src/routing/profiles.test.ts", "nombre"],
  ["f3143dac52b72d57bdcf3b4383fc8f95d108abd187d9ca2a9c99a118c7292a28", "src/routing/profiles.test.ts", "nombre"],
  ["aa64e4b1a0bf37dc08df777b3242aeb2d0f33d9906e43a0e4c28174313590d01", "src/routing/profiles.test.ts", "nombre"],
  ["bec0852f250b9c276a49c7ea883b9f64e53cfe67c5c6def76fcac89c1e5f1f74", "src/routing/profiles.test.ts", "nombre"],
  ["4464805d9d71cfc59705a4ec4004bd49666fadfdf93eb1d62f0078da115d1a53", "src/routing/profiles.test.ts", "nombre"],
  ["047faa02efcc8343f26afd70d34ec3f5b2cc0c9ef9710e6001a49a3b83f265be", "src/routing/profiles.test.ts", "nombre"],
  ["6f690291147ce03bf7441da93c904c9add4eb31f305167fccf6333cb127b9ccf", "src/routing/profiles.test.ts", "nombre"],
  ["e2ab57c9a124974fba2352a7fa00a41ac33f797943499e8aae395769f27e7748", "src/rag/embed.test.ts", "P"],
  ["334aecbd58bba86426a373a7c42dd57a8b8ecd160c6d63aac2de2a4cd6ccd8a0", "src/rag/embed.test.ts", "nombre"],
  ["11378c4cea4b050c46e8a94e532bd68b7a00148568a385e0fc98248331f9096b", "src/rag/embed.test.ts", "nombre"],
  ["12c065b7180e5724332d1a28822cf891a684b88c03d3f8f37a5867f9eafd2de9", "src/rag/retrieve.relevance.test.ts", "coherencia"],
  ["ae4e3ac2b5285cd12f60b48d0293c04a815bcb6cc7e5ba25244cd3913eb342f2", "src/rag/retrieve.relevance.test.ts", "coherencia"],
  ["d8d062b8efa58f0d1d9f3e1dd86c6bac06d1cf741ceeea94ec64268bf4da97e4", "src/routing/classify.test.ts", "coherencia"],
  ["2dcb65b6ea005cfacb43e4c382874a27765d72bf80e43484c324fefc71c7ce9c", "src/routing/classify.test.ts", "coherencia"],
  ["8de8bd1b83a7a7d4e2c80e0c36d0cd9522eb64cb872e7196ae25bc045fe895b0", "src/routing/classify.test.ts", "coherencia"],
  ["2c3ef3c5daae22e163b2288722637869f036942a2b93e52023562cd2ddd8caa8", "src/routing/classify.test.ts", "coherencia"],
  ["6904bc62b1430d9e51839ae21b826f7d6a311a2917aa3044fe8056966cac5171", "src/routing/classify.test.ts", "coherencia"],
  ["013cb108dd87adb5e6f8a1db1649a1a0a89530c807492f57935612cf56e27f36", "src/routing/classify.test.ts", "coherencia"],
  ["797776f0bd80cc81e8a6b73ad4533a9f51428dceee01088111cdd6f23cde53b1", "src/routing/classify.test.ts", "coherencia"],
  ["6fc1358222b7e3b4bd79eb64b688cc607c98bca9e589bc2001b790a609aa2057", "src/rag/pure.test.ts", "coherencia"],
  ["4810428cfb0a6efefc5033ca4496da55246df056bd1b6f10060b1c31ee5d5e0b", "src/rag/pure.test.ts", "coherencia"],
  ["1d3c00fd58bde16d9f1b273ce115f02182172d26290879945f580d07fadee1fb", "src/rag/pure.test.ts", "coherencia"],
  ["4806a86e4a6db9b7a5be943005903e3630e94a9fd0d45320b28176d34b7c9a22", "src/rag/pure.test.ts", "coherencia"],
  ["15699882f3a56a49df1973ce4945afa7de4425825c1abd63296d8fb202f04625", "src/rag/pure.test.ts", "coherencia"],
  ["be59803514b60d3962863c5f9e4f8e3f1fd4deda5515abe9cc00080c4de081aa", "src/rag/pure.test.ts", "coherencia"],
];

// [huella, clase, hogares medidos] de cada línea nombrada que queda.
const ALLOWED: Array<[string, string, string[]]> = [
  ["00bb9d41d515342ae72c8c52d81bb67b3312dba04f0e4c9e11972350f022625e", "otra", ["src/rag/retrieve.lexical.test.ts"]],
  ["01cb05e8c4b265fd1b75ae8c265eeda4d221ca240d66a02af7fcf8e21117182b", "sql", ["src/rag/retrieve.lexical.test.ts"]],
  ["01e9f0b46b78575cd6b186427bf26c37461e1d913f2acfea7d8f06c193096583", "dato", ["src/rag/__fixtures__/contextReserveFit.fixture.ts", "src/routing/executor.stopSignal.test.ts", "src/routing/executor.test.ts"]],
  ["01faa4510fb7681fad6b2a74bdf47e8dbd45940cdcb521f9de0bd59330604363", "dato", ["src/rag/__fixtures__/contextReserveFit.fixture.ts"]],
  ["086ca41f673695c9fbb614d7eeae7238eb87c1aa55f63be73594a1c682740a41", "sql", ["src/rag/db.version.test.ts"]],
  ["0a074eb13311cbde8ddca8835136c14a311c10086ae93c2fce10a781f05b46cc", "otra", ["src/rag/retrieve.lexical.test.ts"]],
  ["0adbbd69937b77b1ea5d94c2a886ec34a665d13b631d4a186c3c750a55d1f4f8", "sql", ["src/rag/db.version.test.ts"]],
  ["0e70586a1583c9bd75c0a89f9fd45702101e528949616bfe3cc96c5b1f315f8e", "otra", ["src/rag/retrieve.lexical.test.ts"]],
  ["0e76b71d94ca4fdb14e2b1a53dd1075f82a04f1ce4d9594026b4ed07f4a81a48", "ruido", ["src/rag/recuperacion.caza0197.test.ts", "src/rag/retrieve.lexical.test.ts", "src/rag/retrieve.noSourceSignals.test.ts"]],
  ["1116ec379cc489ab530ef695a38b4ab6d463c2e5ad82f9191973d5ea5e4490be", "otra", ["src/rag/__fixtures__/contextReserveFit.fixture.ts"]],
  ["1429b6fa614a610ee58fc0bd3b5d3fa43ab36d6ca38da4f8981f8d95f99db4d0", "sql", ["src/rag/recuperacion.caza0197.test.ts"]],
  ["1655f008dbdeef98173e33e1816110b25d5ac9b4480855646dfa319dc56299aa", "espejo", ["src/rag/pure.test.ts"]],
  ["1d576cb302384a2150329c19676dd69c5d4172ea1cf937e968cda9ff187643df", "espejo", ["src/rag/pure.test.ts"]],
  ["2427b810f543d3417c78295454c89a8d56e1dba68c8f28931d251575e5ff45f0", "otra", ["src/rag/pure.test.ts"]],
  ["27ed7ba81f8be4c4fddb9173b821a7c4150f2e0d836258451eccbf6b5f9d427e", "sql", ["src/rag/db.version.test.ts"]],
  ["299e93cb6cbfa758711e0392e4f665010d7aa3cbb76165010ea7ffcc002de68f", "otra", ["src/routing/classify.test.ts"]],
  ["2f4f5ccd2539c043dc89d278d7b944c771afcb69c05a868d2894f7199d329fbc", "dato", ["src/rag/__fixtures__/contextReserveFit.fixture.ts"]],
  ["31a5f3b40512d79932d0c219fa440627d9be10c5c44fa3f3495b79441dc4aaad", "otra", ["src/rag/packGuides.test.ts", "src/rag/packs.multilingual.test.ts", "src/rag/packsRestIntegrity.test.ts"]],
  ["3270c7585a528c037e8223adde13f55ed27eab50a1e58763ba402b1772a700e3", "dato", ["src/rag/__fixtures__/contextReserveFit.fixture.ts"]],
  ["387a2be68cc979adb4d53d502d5282d4a665db7e2ea448f3c3bae0411a434642", "otra", ["src/rag/retrieve.lexical.test.ts"]],
  ["394f48f078fa81d6b74b332da167de1e6b1b5b800fb5381b438391ff3fb8cf90", "otra", ["src/rag/retrieve.lexical.test.ts"]],
  ["4031c43794d4383bd1ffbcdb25cc3891809a11e588dc8cf6790f1e5d3b3d5e4d", "otra", ["src/rag/retrieve.lexical.test.ts"]],
  ["40cde04518b5a349d0c926ac1b7953b564e5a18bbb060ded3d7fe69624259efa", "sql", ["src/rag/recuperacion.caza0197.test.ts"]],
  ["5bce70cd7287ac3a022b99f082eba2bbfafd4f78057c056e2ae6fac65b140b99", "espejo", ["src/routing/router.test.ts"]],
  ["5d0e440964f4007554fd6fba8900c3e7a2daf36478d5b0da2c8f0a2107f7b49c", "espejo", ["src/rag/__fixtures__/contextReserveFit.fixture.ts"]],
  ["61e3381986f6452fd1aec178113ad2c39db949f3ac873ae5199574be75f9840d", "otra", ["src/rag/pure.test.ts"]],
  ["62b3a739a5f5c6115e85ca0835e5081eee680df6179c2c854091cc8aa3bd44e7", "dato", ["src/rag/__fixtures__/contextReserveFit.fixture.ts"]],
  ["66f812ef988c21112923a4ca1531e4f197e8560c634eecd970ffeb0715555ab3", "dato", ["src/rag/__fixtures__/contextReserveFit.fixture.ts"]],
  ["685bcc43c72a454965243dcef32f2abacc7088a6931f7e24f7eea12b2d63b4c0", "dato", ["src/rag/__fixtures__/contextReserveFit.fixture.ts"]],
  ["68943fb2d9f6337484cf099ae4561481c089a45f61d2e89079161946dff3e39f", "otra", ["src/rag/pure.test.ts"]],
  ["69c5b63137a9a727fcbc228f7f5d76f3b602949d2451293154fbd699edf70365", "espejo", ["src/rag/pure.test.ts"]],
  ["716add61299f0ecf1e9c6d5cf76c66f96821d6503470c12b4033313ae2827c86", "otra", ["src/rag/retrieve.lexical.test.ts"]],
  ["75ef4392e03155818aa7e57ac7ce4c6740494aaeac443345b06bba5e254bb748", "otra", ["src/routing/classify.test.ts"]],
  ["772a9e4f50168716494c3ddb90bd87a1512af5fb3825ffa230dc70fcb8166619", "espejo", ["src/rag/packGuides.test.ts", "src/rag/packs.multilingual.test.ts"]],
  ["79157bb3b28a13c39244fa83d2a6d81e5276ee309f7f4884f357021b5eed6d54", "otra", ["src/rag/retrieve.lexical.test.ts"]],
  ["7a5ab06ddf7cd51265e022b93a887ba2f177d771ab77e5a286f942a382362506", "sql", ["src/rag/db.version.test.ts"]],
  ["7b9a9984757ee2301dc393b97fa446d0882e1ea6129addd41f0e329baa24b1d9", "dato", ["src/rag/__fixtures__/contextReserveFit.fixture.ts"]],
  ["7e65d5279b1adcae8e4ef307ecb8fb72b8044b94ff2c2138f002a49e901b8b65", "dato", ["src/routing/executor.test.ts"]],
  ["8056370b2f223b8fed33b2d06af6274d1fb65b65d8c637b1a1cd6671c25e96b8", "otra", ["src/routing/executor.test.ts"]],
  ["896813cdf7088bddcf7818f21349f0d093eed6788dd54d8788973d09fff85d0e", "dato", ["src/rag/__fixtures__/contextReserveFit.fixture.ts"]],
  ["8a5afbca8e3943c01d876895350dbc8496a8161b2f8a3a2bc73b4f17a7df5429", "otra", ["src/routing/classify.test.ts"]],
  ["9088549f4d38c73099bbfd665758163d1e82d599698bd7aa579482e918ef6c1f", "otra", ["src/routing/classify.test.ts"]],
  ["9a11cdafe7b214c476097d87950707e5d62eab35b7a7cff647c509ab0714981d", "otra", ["src/routing/classify.test.ts"]],
  ["9a3810dd77dc2e93ca3fae75c41fa2abf3282de99f52b07bcabaaaebde12f0a0", "dato", ["src/rag/__fixtures__/contextReserveFit.fixture.ts"]],
  ["9b8129e4c1b7f1d4ae5512bbcaf17148f0a40ade62df96829f53978811d85f1c", "otra", ["src/rag/retrieve.lexical.test.ts"]],
  ["9c278ec42e7e91748890aa4b2302e038b466402900069d384d83770b564a60a6", "otra", ["src/rag/retrieve.lexical.test.ts"]],
  ["9fd7645eb7c3b19065d5c3c50957e9cf6b04ef96109cc07e682acd72a3101313", "dato", ["src/rag/embeddingSwitch.test.ts", "src/rag/packGuides.test.ts", "src/rag/packs.multilingual.test.ts", "src/rag/packsRestIntegrity.test.ts"]],
  ["a210b47eed87b04b054c03271426464a26d7124183d8e519c5a6693ec0bc90f7", "espejo", ["src/rag/pure.test.ts"]],
  ["a25374808fd66cd72ff7d0750a0e6649255a3731c2dc841bc48d59304ff9e176", "otra", ["src/routing/executor.test.ts"]],
  ["a4d2cd928ff0a26f69495de706d797e59a8e1a7c4d4b5ff149532d7130078191", "otra", ["src/rag/__fixtures__/contextReserveFit.fixture.ts"]],
  ["a8c72b8a3ff825d7059cad4b38eceef8f7517d3b0232d19d552a01b5deba7025", "otra", ["src/rag/retrieve.lexical.test.ts"]],
  ["b2077e48101e77984bc2bcfd00da757496e755ee2c29e2e1e9330d4f3e2f7de6", "otra", ["src/rag/retrieve.lexical.test.ts"]],
  ["b98264dfc7769b2657b19418180f5fe980cf7396d0eab14040cac6e3febe7f85", "otra", ["src/routing/classify.test.ts"]],
  ["bc03b7d05eada6598ab4c465804af7aa89972df390c0ce46c29ba5eca7862344", "otra", ["src/rag/pure.test.ts"]],
  ["bd0d85f7c762fe10561127f18b437b3c319c2d3534ac8ae99cbcc1e641038309", "espejo", ["src/routing/router.test.ts"]],
  ["bdcc473033b53ce72c3cb796b6bd46b5102715875c26dc1b9d5ae5df4d5e91c1", "dato", ["src/rag/embeddingSwitch.test.ts", "src/rag/packGuides.test.ts", "src/rag/packs.multilingual.test.ts", "src/rag/packsRestIntegrity.test.ts"]],
  ["c1dba1bb792f997d323fb5536a1e59487d6cc1a3d0fb5ba66a65713db4be87e5", "dato", ["src/rag/__fixtures__/contextReserveFit.fixture.ts"]],
  ["c203a92a375c8d9623cb77f7a8f5ad1b13b4a2c471d99012ace9bd685e7234b9", "otra", ["src/routing/classify.test.ts"]],
  ["c2a13a42390a88888093bae69ef8c82db3c1f246bee831ae07265a90bf97f31d", "otra", ["src/routing/router.test.ts"]],
  ["c3b83fc12129bf8636c679b9d96d420ab2ae9cb3d42a6983d5a6fccc6becb15e", "espejo", ["src/routing/classify.test.ts"]],
  ["cacebc8b3b7c8942598c8bac0510fb05bd00d0054d4dbd26b15f546bcfc350c1", "espejo", ["src/rag/pure.test.ts"]],
  ["d193de5aa901c7c2c495b7674f1368dbf9e57299bd3d81324845d574ca297034", "otra", ["src/rag/pure.test.ts"]],
  ["dd4d36552176c1b9c10a62eb76acf434666046d8286a399e805c4d191485cd4e", "otra", ["src/routing/classify.test.ts"]],
  ["dd9fc586aae23117de6e16d06bac960d780411236f9652fd3a007ae6e7c82d93", "dato", ["src/rag/__fixtures__/contextReserveFit.fixture.ts"]],
  ["deb7b82e324cbddcb25386d322ce883cb5053dc03788ff4ccdf7f5e95af3aa9c", "sql", ["src/rag/retrieve.lexical.test.ts"]],
  ["dfc0d9beca5bfe6f8bec34c56ce007fd8432317fa8186079c243cac439665664", "sql", ["src/rag/retrieve.lexical.test.ts"]],
  ["e0bb389f7461c8607d2f528aea8055de73c1a127f5a9a26635ce80af3b8dc668", "otra", ["src/rag/pure.test.ts"]],
  ["e127777b7ca7ee7c6eb676e0144ebe9d0795e86e2f742118dc5a13ba698d702e", "otra", ["src/rag/retrieve.lexical.test.ts"]],
  ["e32f96b5541fa276436c4b7fc97952746c996de216e5c69f77f32e9d14814c63", "dato", ["src/rag/packGuides.test.ts", "src/rag/packs.multilingual.test.ts"]],
  ["fa56495b761a0de4d029728f74fb048f1e3812aa9ec932617210e4b290a5a99c", "espejo", ["src/rag/pure.test.ts"]],
  ["fbbbddbbb2ef9323a073646fd04223ba588a3271f1601c4a201129e844a94cf6", "dato", ["src/rag/__fixtures__/contextReserveFit.fixture.ts"]],
  ["fbbe9c887eb725be0d39a2b0c85edbb9411f65f66a1ab8bf9ebbc5796721c4c7", "otra", ["src/routing/classify.test.ts"]],
  ["ff82c798bcc9f3c3d7094eb04d3381613da245b46a55aeed5be919ded9cbb5a9", "dato", ["src/rag/__fixtures__/contextReserveFit.fixture.ts"]],
];

function* walk(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* walk(p);
    else if (/\.(test|fixture)\.tsx?$/.test(name)) yield p;
  }
}

function digest(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

describe("el texto heredado no vuelve (F-01)", () => {
  const forbidden = new Map(FORBIDDEN.map(([h, f, c]) => [h, `${f} (${c})`]));
  const allowed = new Map(ALLOWED.map(([h, c, homes]) => [h, { cls: c, homes }]));
  const files = [...walk(SRC)].filter((p) => p !== SELF);

  it("ninguna línea reescrita en el barrido vuelve a ningún test", () => {
    const hits: string[] = [];
    for (const file of files) {
      const rel = relative(ROOT, file).split(sep).join("/");
      readFileSync(file, "utf8").split("\n").forEach((raw, i) => {
        const t = raw.trim();
        if (t.length < 30) return;
        const origin = forbidden.get(digest(t));
        if (origin) hits.push(`${rel}:${i + 1} vuelve de ${origin}`);
      });
    }
    expect(hits).toEqual([]);
  });

  it("las líneas nombradas solo aparecen en sus hogares medidos", () => {
    const hits: string[] = [];
    for (const file of files) {
      const rel = relative(ROOT, file).split(sep).join("/");
      readFileSync(file, "utf8").split("\n").forEach((raw, i) => {
        const t = raw.trim();
        if (t.length < 30) return;
        const entry = allowed.get(digest(t));
        if (entry && !entry.homes.includes(rel)) {
          hits.push(`${rel}:${i + 1} lleva una línea ${entry.cls} cuyo hogar es ${entry.homes.join(", ")}`);
        }
      });
    }
    expect(hits).toEqual([]);
  });
});
