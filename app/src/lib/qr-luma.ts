// El QR que Luma le manda a cada invitado: https://luma.com/check-in/<evento>?pk=<clave>, y lu.ma en los de antes
// (https://help.luma.com/p/external-check-in-integration). La clave no dice quién es: la del correo es distinta de la que
// trae la planilla que se exporta, y solo Luma sabe cuál va con cuál. Por eso Rumbo lo reconoce y manda a buscar por
// nombre, en vez de decir que no es una credencial.
const LUMA_CHECK_IN = /^https?:\/\/(?:www\.)?(?:luma\.com|lu\.ma)\/check-in\//i;

export function isLumaCode(text: string): boolean {
  return LUMA_CHECK_IN.test(text.trim());
}
