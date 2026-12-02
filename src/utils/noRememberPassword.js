export function noRememberPasswordProps(fieldName = 'mg-secret') {
  return {
    name: fieldName,
    autoComplete: 'one-time-code',
    'data-lpignore': 'true',
    'data-1p-ignore': 'true',
    'data-bwignore': 'true',
    'data-form-type': 'other',
    spellCheck: false,
    autoCapitalize: 'none',
    autoCorrect: 'off',
  };
}
