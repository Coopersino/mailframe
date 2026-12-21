"""Read-only device metadata and a single screenshot from an owner's trusted iPhone."""
import argparse
import asyncio
import json
import os
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parent.parent
os.environ.setdefault('XDG_DATA_HOME', str(ROOT / '.local/ios-data'))
GMAIL = 'com.google.Gmail'


def failure(code, message):
    return {'ok': False, 'code': code, 'message': message}


async def inspect_and_capture(lockdown, args, serial=None):
    from pymobiledevice3.services.installation_proxy import InstallationProxyService
    if await lockdown.get_value(key='DeviceClass') != 'iPhone':
        return failure('wrong-device', 'Требуется настоящий iPhone, а не iPad или симулятор.')
    product = await lockdown.get_value(key='ProductType')
    if product != 'iPhone13,2':
        return failure('wrong-model', 'Ожидается iPhone 12 (iPhone13,2), подключена другая модель: ' + str(product))
    version = await lockdown.get_value(key='ProductVersion')
    locked = bool(await lockdown.get_value(key='PasswordProtected'))
    from pymobiledevice3.exceptions import MissingValueError
    try:
        developer = await lockdown.get_developer_mode_status()
    except MissingValueError:
        developer = False
    async with InstallationProxyService(lockdown) as installation:
        apps = await installation.get_apps(bundle_identifiers=[GMAIL])
    app_version = apps.get(GMAIL, {}).get('CFBundleShortVersionString')
    profile = {
        'device': {'manufacturer': 'Apple', 'model': product, 'displayName': 'iPhone 12', 'os': 'iOS', 'osVersion': version, 'oneUiVersion': None},
        'client': {'name': 'Gmail', 'packageName': GMAIL, 'version': app_version},
    }
    result = {'ok': True, 'profile': profile, 'locked': locked, 'developerMode': developer}
    if args.operation == 'probe':
        return result
    if locked:
        return failure('locked', 'iPhone заблокирован. Разблокируйте его и откройте тестовое письмо Gmail.')
    if not app_version:
        return failure('gmail-missing', 'Установленный Gmail не найден на iPhone.')
    if not developer:
        return failure('developer-mode-required', 'Для снимка включите на iPhone режим разработчика. См. docs/IPHONE.md. Автоматически он не включается.')
    from pymobiledevice3.services.dvt.instruments.dvt_provider import DvtProvider
    from pymobiledevice3.services.dvt.instruments.screenshot import Screenshot
    async def take(provider):
        async with DvtProvider(provider) as dvt, Screenshot(dvt) as service:
            Path(args.output).write_bytes(await service.get_screenshot())
    if args.wifi:
        await take(lockdown)
    else:
        from pymobiledevice3.remote.userspace_tunnel import UserspaceRsdTunnel
        async with UserspaceRsdTunnel(serial=serial, autopair=False, remotepairing_fallback=False) as provider:
            await take(provider)
    if bool(await lockdown.get_value(key='PasswordProtected')):
        return failure('locked', 'iPhone заблокировался во время захвата. Результат не принят.')
    return result


async def run(args):
    if args.wifi:
        from pymobiledevice3.remote.userspace_tunnel import UserspaceRsdTunnel
        async with UserspaceRsdTunnel(serial=args.udid, autopair=False, remotepairing=True) as provider:
            return await inspect_and_capture(provider, args)
    from pymobiledevice3 import usbmux
    from pymobiledevice3.lockdown import create_using_usbmux
    devices = [device for device in await usbmux.list_devices() if device.is_usb]
    if args.udid:
        devices = [device for device in devices if device.serial == args.udid]
    if not devices:
        return failure('not-connected', 'iPhone не найден по USB. Для настроенного Wi-Fi используйте --wifi; см. docs/IPHONE.md.')
    if len(devices) != 1:
        return failure('ambiguous', 'Подключено несколько устройств Apple. Укажите нужный iPhone через --udid.')
    serial = devices[0].serial
    cache = ROOT / '.local/ios-data/pymobiledevice3'
    cache.mkdir(parents=True, exist_ok=True, mode=0o700)
    async with await create_using_usbmux(serial=serial, connection_type='USB', pair_timeout=15, pairing_records_cache_folder=cache) as lockdown:
        return await inspect_and_capture(lockdown, args, serial)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('operation', choices=['probe', 'capture'])
    parser.add_argument('--udid')
    parser.add_argument('--wifi', action='store_true')
    parser.add_argument('--output')
    args = parser.parse_args()
    if args.operation == 'capture' and not args.output:
        parser.error('--output required for capture')
    try:
        result = asyncio.run(asyncio.wait_for(run(args), timeout=95))
    except ImportError:
        result = failure('dependencies', 'Не установлены зависимости iPhone. См. requirements-ios.txt и docs/IPHONE.md.')
    except TimeoutError:
        result = failure('timeout', 'iPhone не ответил вовремя. Проверьте USB, разблокировку и доверие Mac.')
    except Exception as error:
        # Library tracebacks can contain device identifiers or pairing information; do not print them.
        name = type(error).__name__
        if any(word in name for word in ('Pair', 'Password', 'Trust', 'UserDenied')):
            result = failure('trust-required', 'Разблокируйте iPhone и подтвердите «Доверять этому компьютеру?».')
        elif name in ('UserspaceTunnelUnavailableError', 'DeviceNotFoundError') and args.wifi:
            result = failure('wifi-not-paired', 'Нет доступного сопряжённого iPhone по Wi-Fi. Нужны одна сеть и первичное сопряжение; см. docs/IPHONE.md.')
        else:
            result = failure('device-service', 'Не удалось обратиться к службе iPhone (' + name + '). Проверьте подключение; см. docs/IPHONE.md.')
    print(json.dumps(result, ensure_ascii=False))


if __name__ == '__main__':
    main()
