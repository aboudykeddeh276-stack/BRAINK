(function(root){'use strict';
class ElmSession{
constructor(){this.pending=null;this.buffer='';this.open=false;this.busy=false;this.origin='Bluetooth';}
receive(text){this.buffer+=text;if(this.buffer.length>65536){this.fail('Adapter response exceeded 64 KiB.');return;}if(this.pending&&this.buffer.includes('>')){const text=this.buffer.slice(0,this.buffer.indexOf('>'));this.buffer=this.buffer.slice(this.buffer.indexOf('>')+1);const p=this.pending;this.pending=null;clearTimeout(p.timer);p.resolve(text);}}
fail(message){if(this.pending){clearTimeout(this.pending.timer);this.pending.reject(Error(message));this.pending=null;}this.open=false;}
async command(text){if(this.pending)throw Error('Wait for the active adapter request.');this.buffer='';const result=new Promise((resolve,reject)=>{const timer=setTimeout(()=>{this.pending=null;reject(Error('Adapter response timed out.'));},5000);this.pending={resolve,reject,timer};});try{await this.send(text+'\r');}catch(e){this.fail(e.message);}return result;}
async initialize(){for(const cmd of ['ATE0','ATL0','ATS0','ATH0','ATSP0']){const result=await this.command(cmd);if(/\?|ERROR|UNABLE/i.test(result))throw Error('ELM adapter rejected '+cmd);}this.open=true;}
async readPid(pid){if(!this.open)throw Error('Connect an ELM-compatible adapter first.');if(this.busy)throw Error('A diagnostic request is already running.');this.busy=true;try{const raw=await this.command('01'+pid.toString(16).padStart(2,'0').toUpperCase());if(/NO DATA|UNABLE|STOPPED|ERROR/i.test(raw))throw Error(raw.trim());const lines=raw.split(/[\r\n]/).map(x=>x.trim()).filter(x=>/^[\da-f\s]+$/i.test(x)&&x.replace(/\s/g,'').toLowerCase().startsWith('41'+pid.toString(16).padStart(2,'0')));if(!lines.length)throw Error('No matching header-free ELM response.');return{...OBDWorkspace.capture(lines[0]),origin:this.origin};}finally{this.busy=false;}}
}
class BleElm extends ElmSession{
constructor(bluetooth=navigator.bluetooth){super();this.bluetooth=bluetooth;this.origin='Bluetooth LE / ELM';this.onValue=e=>this.receive(new TextDecoder().decode(e.target.value));}
async connect(serviceUuid,rxUuid,txUuid){if(!this.bluetooth)throw Error('Web Bluetooth is unavailable in this browser. Use the native APK Bluetooth passthrough.');if(!serviceUuid||!rxUuid||!txUuid)throw Error('Enter the service, notify and write UUIDs from your adapter profile.');this.device=await this.bluetooth.requestDevice({filters:[{services:[serviceUuid]}],optionalServices:[serviceUuid]});return this.attach(serviceUuid,rxUuid,txUuid);}
async reconnect(device,serviceUuid,rxUuid,txUuid){this.device=device;return this.attach(serviceUuid,rxUuid,txUuid);}
async attach(serviceUuid,rxUuid,txUuid){this.device.addEventListener('gattserverdisconnected',()=>this.fail('Bluetooth device disconnected. Reconnect to continue.'));try{const server=await this.device.gatt.connect();const service=await server.getPrimaryService(serviceUuid);this.rx=await service.getCharacteristic(rxUuid);this.tx=await service.getCharacteristic(txUuid);this.rx.addEventListener('characteristicvaluechanged',this.onValue);await this.rx.startNotifications();await this.initialize();return this.device.name||'Bluetooth LE adapter';}catch(e){this.close();throw e;}}
async send(text){const data=new TextEncoder().encode(text);for(let offset=0;offset<data.length;offset+=20){const part=data.slice(offset,offset+20);if(this.tx.properties.write)await this.tx.writeValueWithResponse(part);else await this.tx.writeValueWithoutResponse(part);}}
close(){this.rx?.removeEventListener('characteristicvaluechanged',this.onValue);this.device?.gatt?.disconnect();this.fail('Bluetooth session closed.');}
}
class SppElm extends ElmSession{
constructor(io){super();this.io=io;this.origin='Native Bluetooth SPP / ELM';}
async connect(mac){if(this.io.btOpen(mac)!==1)throw Error('Native Bluetooth connection failed. Pair the adapter in Android first.');this.timer=setInterval(()=>{try{const text=this.io.btPollRxRaw();if(text)this.receive(text);}catch(e){this.close();}},25);try{await this.initialize();return mac;}catch(e){this.close();throw e;}}
async send(text){if(this.io.btTxRaw(text)!==text.length)throw Error('Native Bluetooth write failed.');}
close(){clearInterval(this.timer);this.io.btClose();this.fail('Bluetooth session closed.');}
}
root.KeddehBluetooth=Object.freeze({ElmSession,BleElm,SppElm});
})(globalThis);
