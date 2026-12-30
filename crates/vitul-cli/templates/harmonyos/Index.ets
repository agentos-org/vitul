import { webview } from '@kit.ArkWeb';
import { common } from '@kit.AbilityKit';
import { Host } from './Host';

const ORIGIN: string = 'https://vitul.invalid';
const ENTRY: string = ORIGIN + '/index.html';

function mime(path: string): string {
  const types: Record<string, string> = {
    'html': 'text/html', 'js': 'text/javascript', 'mjs': 'text/javascript',
    'css': 'text/css', 'json': 'application/json', 'wasm': 'application/wasm',
    'png': 'image/png', 'svg': 'image/svg+xml', 'webp': 'image/webp',
    'jpg': 'image/jpeg', 'jpeg': 'image/jpeg', 'gif': 'image/gif', 'ico': 'image/x-icon',
    'woff2': 'font/woff2', 'woff': 'font/woff', 'ttf': 'font/ttf',
    'mp4': 'video/mp4', 'mp3': 'audio/mpeg', 'txt': 'text/plain'
  };
  return types[path.slice(path.lastIndexOf('.') + 1).toLowerCase()] ?? 'application/octet-stream';
}

// Serve Vite's ES modules from one synthetic secure origin, including in debug builds.
function asset(url: string): WebResourceResponse | null {
  if (!url.startsWith(ORIGIN + '/')) return null;
  let path: string = '';
  try {
    path = decodeURIComponent(url.slice(ORIGIN.length + 1).split(/[?#]/)[0]);
  } catch {
    path = '';
  }
  const response = new WebResourceResponse();
  if (!path || path.includes('\\') || path.includes('\0') ||
      path.split('/').some((part: string) => part === '..' || part === '.' || part === '')) {
    response.setResponseCode(404);
    response.setReasonMessage('Not Found');
    response.setResponseData('');
    return response;
  }
  response.setResponseData($rawfile('web/' + path));
  response.setResponseCode(200);
  response.setReasonMessage('OK');
  response.setResponseMimeType(mime(path));
  response.setResponseEncoding('utf-8');
  response.setResponseHeader([
    { headerKey: 'Cache-Control', headerValue: 'no-store' },
    { headerKey: 'Content-Security-Policy', headerValue:
      "script-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-src 'none'; frame-ancestors 'none'" }
  ]);
  return response;
}

@Entry
@Component
struct Index {
  private controller: webview.WebviewController = new webview.WebviewController();
  private host?: Host;

  private disconnect(): void {
    this.host?.close();
    this.host = undefined;
  }

  aboutToDisappear(): void {
    this.disconnect();
  }

  build() {
    Web({ src: ENTRY, controller: this.controller })
      .javaScriptAccess(true)
      .domStorageAccess(true)
      .fileAccess(false)
      .onLoadIntercept((event) => {
        if (!event) return true;
        return event.data.getRequestUrl().split(/[?#]/)[0] !== ENTRY;
      })
      // ArkWeb passes through external requests on null. API 12 omits null from its return type.
      .onInterceptRequest((event) => asset(event.request.getRequestUrl())!)
      .onPageBegin(() => this.disconnect())
      .onPageEnd((event) => {
        if (!event || event.url.split(/[?#]/)[0] !== ENTRY || this.host) return;
        const ports = this.controller.createWebMessagePorts();
        this.host = new Host(getContext(this) as common.UIAbilityContext, ports[1]);
        this.controller.postMessage('vitul:harmonyos', [ports[0]], ORIGIN);
      })
      .width('100%')
      .height('100%')
  }
}
