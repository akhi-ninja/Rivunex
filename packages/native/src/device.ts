export type Permission="clipboard-read"|"clipboard-write"|"camera"|"location";
export type PermissionState="granted"|"denied"|"prompt"|"unavailable";
export type HapticStyle="light"|"medium"|"heavy";
export interface DeviceHost {
  readonly platform:"ios"|"android"|"test";
  permission?(name:Permission):Promise<PermissionState>;
  requestPermission?(name:Permission):Promise<PermissionState>;
  readClipboard?():Promise<string>;
  writeClipboard?(text:string):Promise<void>;
  haptic?(style:HapticStyle):Promise<void>;
}
export function createDeviceAPI(host:DeviceHost,policy:(operation:Permission|"haptic")=>boolean|Promise<boolean>){
  async function allowed(operation:Permission|"haptic"){
    if(await policy(operation)!==true)throw Error("Device operation denied");
  }
  function validatePermission(name:Permission){if(!["clipboard-read","clipboard-write","camera","location"].includes(name))throw Error("Unknown permission");}
  async function permission(name:Permission):Promise<PermissionState>{
    validatePermission(name);
    const state=await host.permission?.(name)??"unavailable";
    if(!["granted","denied","prompt","unavailable"].includes(state))throw Error("Invalid permission response");
    return state;
  }
  async function requirePermission(name:Permission){
    await allowed(name);if(await permission(name)!=="granted")throw Error("Device permission not granted");
  }
  return Object.freeze({
    platform:host.platform,
    capabilities:Object.freeze({permissions:!!host.permission,requestPermission:!!host.requestPermission,clipboardRead:!!host.readClipboard,clipboardWrite:!!host.writeClipboard,haptic:!!host.haptic}),
    async permission(name:Permission){validatePermission(name);await allowed(name);return permission(name);},
    async requestPermission(name:Permission):Promise<PermissionState>{
      validatePermission(name);await allowed(name);
      if(!host.requestPermission)return "unavailable";
      const state=await host.requestPermission(name);
      if(!["granted","denied","prompt","unavailable"].includes(state))throw Error("Invalid permission response");return state;
    },
    async readClipboard(){await requirePermission("clipboard-read");if(!host.readClipboard)throw Error("Clipboard unavailable");const text=await host.readClipboard();if(typeof text!=="string"||text.length>100000)throw Error("Invalid clipboard response");return text;},
    async writeClipboard(text:string){if(typeof text!=="string"||text.length>100000)throw Error("Invalid clipboard text");await requirePermission("clipboard-write");if(!host.writeClipboard)throw Error("Clipboard unavailable");await host.writeClipboard(text);},
    async haptic(style:HapticStyle="light"){if(!["light","medium","heavy"].includes(style))throw Error("Invalid haptic style");await allowed("haptic");if(!host.haptic)throw Error("Haptic feedback unavailable");await host.haptic(style);}
  });
}
