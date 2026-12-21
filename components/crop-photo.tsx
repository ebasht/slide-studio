import type { CropPhoto as CropPhotoData } from "@/content/site";

function percent(value: number) {
  return `${(value * 100).toFixed(4)}%`;
}

export function CropPhoto({
  photo,
  alt,
  lazy = true,
}: {
  photo: CropPhotoData;
  alt: string;
  lazy?: boolean;
}) {
  return (
    <div
      className="crop"
      style={{
        aspectRatio: `${photo.width}/${photo.height}`,
        ["--crop-ratio" as string]: photo.width / photo.height,
      }}
    >
      {/* Crop uses absolute offsets from the prototype; next/image wrappers would break it. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={photo.src}
        alt={alt}
        loading={lazy ? "lazy" : undefined}
        style={{
          width: percent(photo.fullWidth / photo.width),
          left: `-${percent(photo.x / photo.width)}`,
          top: `-${percent(photo.y / photo.height)}`,
        }}
      />
    </div>
  );
}
