/** @jsxImportSource react */
import { Avatar as Base } from "@base-ui/react/avatar"
import { IconUserCircle } from "@tabler/icons-react"

/** The picture at twice the drawn size, so it stays sharp on a dense screen. */
const sized = (image: string, size: number) => {
  const url = URL.parse(image)
  if (url?.hostname !== "avatars.githubusercontent.com") return image
  url.searchParams.set("s", String(size * 2))
  return url.href
}

/**
 * A person's picture, or the person icon while it loads and when there is none. It is decoration:
 * the name stands beside it.
 */
export function Avatar({
  image,
  size,
}: {
  readonly image: string | null
  /** The side in pixels. */
  readonly size: number
}) {
  return (
    <Base.Root
      aria-hidden
      className="inline-flex shrink-0 overflow-hidden rounded-full"
      style={{ width: size, height: size }}>
      {image !== null && (
        <Base.Image
          src={sized(image, size)}
          alt=""
          width={size}
          height={size}
          referrerPolicy="no-referrer"
          className="size-full object-cover"
        />
      )}
      <Base.Fallback className="inline-flex">
        <IconUserCircle size={size} />
      </Base.Fallback>
    </Base.Root>
  )
}
