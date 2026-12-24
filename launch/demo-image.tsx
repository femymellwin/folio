/* eslint-disable @next/next/no-img-element -- Static public demo assets do not use the Next.js image server. */
import type {ImgHTMLAttributes} from "react";
export default function DemoImage({src,...props}:ImgHTMLAttributes<HTMLImageElement>&{unoptimized?:boolean;priority?:boolean;fill?:boolean}){
  const {unoptimized,priority,fill,...imageProps}=props;
  void unoptimized;void priority;void fill;
  const file=typeof src==="string"&&src.startsWith("/brands/")?"./assets/brands/"+src.slice(8):src;
  return <img {...imageProps} src={file} alt={imageProps.alt??""}/>;
}
