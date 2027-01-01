export const titleLimit = 96

export const saveExample = (input: string) => {
  const title = input.trim()
  return { title: title.length > titleLimit ? '' : title.replace(/\s+/g, ' ') }
}
