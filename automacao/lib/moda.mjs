// Produtos de MODA vão só para o Instagram "Look da Moda" (META_IG_USER_ID_MODA + META_IG_TOKEN_MODA),
// nunca para o perfil principal. O resto segue no perfil principal.
import { MARCA } from "../../lib/brand.mjs";

const MODA = /\b(vestid[oa]s?|saias?|blusas?|blusinhas?|cropped|croped|top\s+(?:feminino|cropped)|camisetas?|camisas?|regatas?|jaquetas?|casacos?|moletom|cardig[aã]|macac[aã]o|macaquinho|conjunto\s+(?:feminino|masculino|infantil|de\s+(?:cal[cç]a|short|saia|blusa))|cal[cç]as?|bermudas?|shorts?|legging|saruel|pantalona|alfaiataria|body|lingerie|suti[aã]|calcinha|biqu[ií]ni|mai[oô]|sungas?|pijamas?|sapat(?:o|os|ilha)|sand[aá]lias?|rasteirinha|t[eê]nis|botas?|botinas?|chinelos?|bolsas?|mochila feminina|cinto|[oó]culos de sol|brincos?|colar|pulseira|an[eé]is|v[eé]us?|moda\s+(?:feminina|masculina|evang[eé]lica|praia|fitness|plus))\b/i;
const NAO_MODA = /\b(capa\s+protetora|cabides?|organizador|porta[- ]?(?:calcinha|sapato|joias)|caixa|m[aá]quina|escova|removedor|aspirador|varal|tapete|toalha|len[cç]ol|fronha|edredom|cortina|panos?\s+de\s+prato|colch[aã]o|sof[aá]|mesa|cadeira|pet|cachorro|gato|carro|autom[oó]vel|celular|capinha|fone|cabo|carregador)\b/i;

const NAO_MODA_FORTE = /\b(capa\s+protetora|cabides?|organizador|porta[- ]?(?:calcinha|sapato|joias)|sapateira|guarda[- ]?roupa)\b/i;

// Só a marca Minhas Ofertas tem o perfil Look da Moda; nas outras (ex.: mixdapri) nada é desviado.
export function ehModa(texto = "") {
  if (MARCA !== "minhasofertas") return false;
  const t = String(texto || "");
  if (!t.trim()) return false;
  if (NAO_MODA_FORTE.test(t)) return false;
  if (NAO_MODA.test(t) && !/\b(vestid[oa]|saia|blusa|cal[cç]a|sapato|bota|sand[aá]lia)\b/i.test(t)) return false;
  return MODA.test(t);
}
