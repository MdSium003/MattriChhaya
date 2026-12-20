/* The mark: mother and child in one stroke. It sits on its own warm
   paper, so it reads the same on the night sky and on a white page. */
export function Logo({ size = 32, className = '' }: { size?: number; className?: string }) {
  const src = size > 96 ? '/logo-256.png' : '/logo-128.png'
  return <img className={'logo ' + className} src={src} width={size} height={size} alt="" decoding="async" draggable={false} />
}
