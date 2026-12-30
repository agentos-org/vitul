import { abilityAccessCtrl, common } from '@kit.AbilityKit';
import { pasteboard } from '@kit.BasicServicesKit';

export async function readText(context: common.UIAbilityContext): Promise<string> {
  const result = await abilityAccessCtrl.createAtManager().requestPermissionsFromUser(
    context, ['ohos.permission.READ_PASTEBOARD']);
  if (result.authResults[0] !== 0) throw new Error('Clipboard access denied.');
  return (await pasteboard.getSystemPasteboard().getData()).getPrimaryText();
}
