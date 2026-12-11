/** Só os dígitos do texto digitado (máx. 11). */
export function somenteDigitosCpf(valor: string) {
  return valor.replace(/\D/g, "").slice(0, 11);
}

/** 000.000.000-00 conforme o usuário digita. */
export function formatarCpf(valor: string) {
  const d = somenteDigitosCpf(valor);
  return d
    .replace(/^(\d{3})(\d)/, "$1.$2")
    .replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d{1,2})$/, ".$1-$2");
}

/** CPF com 11 dígitos e dígitos verificadores corretos. */
export function cpfValido(cpf: string) {
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1{10}$/.test(cpf)) return false;
  for (const tamanho of [9, 10]) {
    let soma = 0;
    for (let i = 0; i < tamanho; i++) soma += Number(cpf[i]) * (tamanho + 1 - i);
    const digito = ((soma * 10) % 11) % 10;
    if (digito !== Number(cpf[tamanho])) return false;
  }
  return true;
}
