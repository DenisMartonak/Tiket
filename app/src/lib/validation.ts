export const validName = (name: string) => {
  const length = Array.from(name.trim()).length
  return length >= 1 && length <= 30
}
export const validEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())
export const validPassword = (password: string) => password.length >= 8
