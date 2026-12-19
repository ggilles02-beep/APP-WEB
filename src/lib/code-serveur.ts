/** Code serveur : 4 à 6 chiffres, sans répétition ni suite évidente. */
export function codeServeurValide(pin: string) {
  return /^\d{4,6}$/.test(pin) && !/^(\d)\1+$/.test(pin) && !["1234", "12345", "123456", "4321", "0123", "2580"].includes(pin);
}
