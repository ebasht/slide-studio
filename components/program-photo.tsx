import Image from "next/image";
import type { ProgramPhoto as ProgramPhotoData } from "@/content/site";

export function ProgramPhoto({
  photo,
  lazy = true,
  fill = false,
  sizes,
}: {
  photo: ProgramPhotoData;
  lazy?: boolean;
  fill?: boolean;
  sizes: string;
}) {
  if (fill) {
    return (
      <Image
        src={photo.src}
        alt={photo.alt}
        fill
        sizes={sizes}
        loading={lazy ? "lazy" : "eager"}
        style={{ objectFit: "cover" }}
      />
    );
  }

  return (
    <Image
      src={photo.src}
      alt={photo.alt}
      width={photo.width}
      height={photo.height}
      sizes={sizes}
      loading={lazy ? "lazy" : "eager"}
    />
  );
}
