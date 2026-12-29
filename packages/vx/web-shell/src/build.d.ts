export declare const homeShell: (
  product: 'todos' | 'notes'
) => (build: {
  options: { dev: boolean; output: { publicDir: string } }
}) => void
