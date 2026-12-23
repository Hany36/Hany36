' Starts tray.ps1 without a console window.
Set fso = CreateObject("Scripting.FileSystemObject")
CreateObject("WScript.Shell").Run "powershell -NoProfile -STA -ExecutionPolicy Bypass -File """ & fso.GetParentFolderName(WScript.ScriptFullName) & "\tray.ps1""", 0, False
