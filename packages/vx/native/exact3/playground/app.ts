// vx-bot/NOTE: This example uses the same local TypeScript path as a live Native Go session.
export const saveExample = (input: string) => {
  const title = input.trim().replace(/\s+/g, ' ')
  return { title: title.length > 96 ? '' : title }
}
