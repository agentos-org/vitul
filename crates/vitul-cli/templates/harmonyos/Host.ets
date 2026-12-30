import { common } from '@kit.AbilityKit';
import { webview } from '@kit.ArkWeb';
import { picker } from '@kit.CoreFileKit';
import { pasteboard } from '@kit.BasicServicesKit';
import { notificationManager } from '@kit.NotificationKit';
import nativeBridge from 'libvitul.so';
import { readText } from './Pasteboard';

interface FileFilter {
  name: string;
  extensions: string[];
}

interface Payload {
  text?: string;
  title?: string;
  body?: string;
  url?: string;
  filters?: FileFilter[];
}

interface Request {
  id: number;
  method: string;
  payload: Payload;
}

export class Host {
  private context: common.UIAbilityContext;
  private port: webview.WebMessagePort;
  private closed: boolean = false;

  constructor(context: common.UIAbilityContext, port: webview.WebMessagePort) {
    this.context = context;
    this.port = port;
    port.onMessageEvent((message: webview.WebMessage) => {
      if (typeof message === 'string' && !this.closed) {
        this.receive(message);
      }
    });
  }

  close(): void {
    this.closed = true;
    nativeBridge.shutdown();
    this.port.close();
  }

  private reply(id: number, response: string): void {
    if (this.closed) return;
    // Both response sources serialize JSON. No reply is evaluated as script.
    this.port.postMessageEvent(`{"id":${id},"response":${response}}`);
  }

  private async receive(message: string): Promise<void> {
    let id: number = 0;
    try {
      const req = JSON.parse(message) as Request;
      if (!Number.isSafeInteger(req.id) || req.id <= 0) return;
      id = req.id;
      if (req.method === 'opentool') {
        nativeBridge.dispatch(message, (response: string) => this.reply(id, response));
        return;
      }
      const value = await this.invoke(req.method, req.payload);
      this.reply(id, JSON.stringify({ value: value }));
    } catch (error) {
      if (id > 0) this.reply(id, JSON.stringify({ error: (error as Error).message || 'HarmonyOS host call failed' }));
    }
  }

  private async invoke(method: string, payload: Payload): Promise<string | null> {
    switch (method) {
      case 'window.minimize':
        await this.context.moveAbilityToBackground();
        return null;
      case 'window.close':
        await this.context.terminateSelf();
        return null;
      case 'clipboard.readText':
        return readText(this.context);
      case 'clipboard.writeText':
        await pasteboard.getSystemPasteboard().setData(
          pasteboard.createData(pasteboard.MIMETYPE_TEXT_PLAIN, payload.text ?? ''));
        return null;
      case 'dialog.openFile': {
        const options = new picker.DocumentSelectOptions();
        options.maxSelectNumber = 1;
        if (payload.filters && payload.filters.length > 0) {
          options.fileSuffixFilters = payload.filters.map((filter: FileFilter) =>
            filter.name + '|' + filter.extensions.map((ext: string) => '.' + ext).join(','));
        }
        const files = await new picker.DocumentViewPicker(this.context).select(options);
        return files.length > 0 ? files[0] : null;
      }
      case 'notification.show':
        if (!(await notificationManager.isNotificationEnabled())) {
          await notificationManager.requestEnableNotification(this.context);
        }
        await notificationManager.publish({
          id: 1,
          content: {
            notificationContentType: notificationManager.ContentType.NOTIFICATION_CONTENT_BASIC_TEXT,
            normal: { title: payload.title ?? '', text: payload.body ?? '' }
          }
        });
        return null;
      case 'opener.openUrl': {
        const url = payload.url ?? '';
        if (!/^https?:\/\/[^\s/]+/i.test(url)) throw new Error('Expected an HTTP(S) URL.');
        await this.context.openLink(url, { appLinkingOnly: false });
        return null;
      }
      default:
        throw new Error(`Unsupported HarmonyOS host operation: ${method}`);
    }
  }
}
