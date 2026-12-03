const FORMATS = {
  AT:/^U\d{8}$/, BE:/^[01]\d{9}$/, BG:/^\d{9,10}$/, CY:/^\d{8}[A-Z]$/, CZ:/^\d{8,10}$/, DE:/^\d{9}$/, DK:/^\d{8}$/,
  EE:/^\d{9}$/, EL:/^\d{9}$/, ES:/^[A-Z0-9]\d{7}[A-Z0-9]$/, FI:/^\d{8}$/, FR:/^[A-Z0-9]{2}\d{9}$/, HR:/^\d{11}$/,
  HU:/^\d{8}$/, IE:/^(\d{7}[A-Z]{1,2}|\d[A-Z+*]\d{5}[A-Z])$/, IT:/^\d{11}$/, LT:/^(\d{9}|\d{12})$/, LU:/^\d{8}$/,
  LV:/^\d{11}$/, MT:/^\d{8}$/, NL:/^\d{9}B\d{2}$/, PL:/^\d{10}$/, PT:/^\d{9}$/, RO:/^\d{2,10}$/, SE:/^\d{12}$/,
  SI:/^\d{8}$/, SK:/^\d{10}$/, XI:/^(\d{9}|\d{12}|GD\d{3}|HA\d{3})$/,
};

export function checkFormat(input) {
  const normalized = input.toUpperCase().replace(/[\s.\-_/]/g, '');
  const match = /^([A-Z]{2})(.+)$/.exec(normalized);
  let status = 'MALFORMED';
  if (match) {
    const [, country, nationalNumber] = match;
    if (!FORMATS[country]) status = 'UNSUPPORTED_COUNTRY';
    else if (FORMATS[country].test(nationalNumber)) status = 'FORMAT_ONLY';
  }
  return {
    input,
    normalized,
    status,
    formatValid: status === 'FORMAT_ONLY',
    valid: null,
    name: null,
    address: null,
    requestDate: null,
    consultationProof: null,
  };
}
