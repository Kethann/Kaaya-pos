# CafePOS.exe: start the POS with a double-click

`CafePOS.exe` has Node.js inside it, so the counter computer needs nothing installed. Double-click it: the POS starts and opens in the browser. Keep its black window open (you can minimise it). Closing it stops the POS. Your data stays safe either way.

## Put it on the counter computer

1. Copy the **whole cafe-pos folder**, with `CafePOS.exe` inside it, to the counter computer (for example `C:\cafe-pos`). The exe runs the `backend` and `frontend` folders next to it, so it must stay in the cafe-pos folder.
2. Double-click `CafePOS.exe`. Windows may ask to allow it through the firewall: allow **private networks**.
3. If the folder came through a download, Windows may show "Windows protected your PC". Press **More info, Run anyway**. A copy from a USB drive does not show this.

| To | Do |
|---|---|
| Start the POS | Double-click `CafePOS.exe` |
| Try it with sample orders | Run `CafePOS.exe --demo` |
| Test the online copy | Double-click `windows\Online check.bat` (see [ONLINE.md](ONLINE.md)) |
| Start it when the computer starts | Double-click `windows\Start with Windows - ON.bat` |
| Stop starting it by itself | Double-click `windows\Start with Windows - OFF.bat` |

Starting it twice is harmless: the second one just opens the browser.

## After a power cut

1. **windows\Start with Windows - ON.bat** makes the POS start when Windows signs in.
2. Let Windows sign in by itself: press Win+R, type `netplwiz`, untick "Users must enter a user name and password", and enter the password. If that box is missing, use a Windows account with no password for the counter.
3. In the computer's BIOS (usually Del or F2 while it starts), set **Restore on AC power loss** to **Power On**. The computer then switches itself on when the power returns.
4. Put the computer, the Wi-Fi router and the printer on a UPS.

## Build it again

You only need to rebuild to update the Node.js inside it. Code changes in `backend` or `frontend` need no rebuild.

On a Windows computer with Node.js 22.13 or newer and internet, in the cafe-pos folder:

```
npm run build-exe
```

This makes a fresh `CafePOS.exe` (about 80 MB). The first build downloads a small Node tool called postject.
