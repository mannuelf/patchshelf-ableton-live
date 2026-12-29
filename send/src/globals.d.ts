declare const SITE: string;
declare const LOCAL_TEST: boolean;
declare const VERSION: string;

declare module "*.png" {
  const content: string;
  export default content;
}

declare module "*.html" {
  const content: string;
  export default content;
}

declare module "*.css" {
  const content: string;
  export default content;
}
