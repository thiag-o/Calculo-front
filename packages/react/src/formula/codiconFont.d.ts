// The URL of Monaco's codicon font, given by the `fc-codicon-font-on-demand` plugin of vite.config.ts (ADR 0080).
declare module 'virtual:fc-codicon-font' {
  const url: string;
  export default url;
}
