"""Windows 配对窗口只共享用户勾选的文献。"""
import argparse
import ipaddress
import json
import os
import socket
import tempfile

from pathlib import Path
import tkinter as tk
from tkinter import ttk, filedialog, messagebox
import qrcode
from PIL import ImageTk
from .companion import Companion, ID

def addresses():
    values=set()
    try:
        values.update(socket.gethostbyname_ex(socket.gethostname())[2])
        with socket.socket(socket.AF_INET,socket.SOCK_DGRAM) as udp:
            udp.connect(('192.0.2.1',9));preferred=udp.getsockname()[0]
    except OSError: preferred=''
    # 平板只接受局域网地址；系统默认路由可能经过代理的虚拟网卡。
    networks=tuple(map(ipaddress.ip_network,('10.0.0.0/8','172.16.0.0/12','192.168.0.0/16','169.254.0.0/16')))
    candidates=dict.fromkeys([preferred,*sorted(values)])
    return [x for x in candidates if x and any(ipaddress.ip_address(x) in net for net in networks)] or ['127.0.0.1']

def main():
    parser=argparse.ArgumentParser()
    base=Path(os.environ.get('APPDATA',Path.home()))/'EasyRead-Tablet-Test'
    parser.add_argument('--library',type=Path,default=base/'data/library')
    parser.add_argument('--cache',type=Path,default=base/'OfflineWeb')
    parser.add_argument('--state',type=Path,default=base/'Pairing')
    parser.add_argument('--share',action='append',default=[],metavar='ID',help='启动时共享明确指定的文献，可重复使用')
    parser.add_argument('--check',action='store_true',help='检查打包后的配对和二维码依赖')
    args=parser.parse_args()
    if args.check:
        with tempfile.TemporaryDirectory() as tmp:
            folder=Path(tmp)
            service=Companion(folder,folder,folder,port=0)
            try:
                root=tk.Tk();root.withdraw()
                picture=ImageTk.PhotoImage(qrcode.make(service.pairing()).convert('RGB'),master=root)
                if picture.width()<=0:raise RuntimeError('无法绘制二维码')
                root.destroy()
            finally:service.close()
        return
    root=tk.Tk();root.title('EasyRead · 平板配对');root.geometry('640x720')
    parent=ttk.Frame(root,padding=16);parent.pack(fill='both',expand=True)
    lib=tk.StringVar(value=str(args.library));addr=tk.StringVar(value=addresses()[0]);status=tk.StringVar(value='勾选允许平板下载和同步的文献。');items=[]
    service=None;qr=None
    def refresh():
        box.delete(0,'end');items.clear()
        for p in sorted(Path(lib.get()).glob('*/paper.json')):
            if not ID.fullmatch(p.parent.name):continue
            try:meta=json.loads(p.read_bytes())['meta']
            except (OSError,KeyError,ValueError):continue
            items.append(p.parent.name);box.insert('end',meta.get('title_zh') or meta.get('title_en') or p.parent.name)
    def change():
        folder=filedialog.askdirectory(title='选择 Windows 阅读器正在使用的文献库')
        if folder:
            stop();lib.set(folder);refresh()
    def stop():
        nonlocal service
        if service: service.close();service=None
        code.configure(image='');link.set('');status.set('共享已停止。')
    def open_pair():
        nonlocal service,qr
        selected=[items[n] for n in box.curselection()]
        if not selected:messagebox.showinfo('共享文献','请先选择至少一篇文献。');return
        try:
            if service and (service.http.server_address[0]!=addr.get() or service.library!=Path(lib.get())):stop()
            if not service: service=Companion(args.state,Path(lib.get()),args.cache,addr.get())
            service.share(selected);uri=service.pairing();link.set(uri)
            img=qrcode.make(uri).convert('RGB');img.thumbnail((270,270),resample=0)
            qr=ImageTk.PhotoImage(img);code.configure(image=qr)
            status.set('共享已开启。二维码五分钟有效，可重新生成。已配对的设备可直接连接。')
        except Exception as e:messagebox.showerror('无法开启共享',str(e))
    ttk.Label(parent,text='共享文献库').pack(anchor='w')
    row=ttk.Frame(parent);row.pack(fill='x');ttk.Label(row,textvariable=lib,wraplength=465).pack(side='left');ttk.Button(row,text='选择文献库',command=change).pack(side='right')
    ttk.Button(row,text='刷新列表',command=refresh).pack(side='right')
    box=tk.Listbox(parent,selectmode='multiple',exportselection=False,height=9);box.pack(fill='both',expand=True,pady=6)
    row=ttk.Frame(parent);row.pack(fill='x');ttk.Label(row,text='本机局域网地址').pack(side='left');ttk.Combobox(row,textvariable=addr,values=addresses(),width=17).pack(side='left')
    ttk.Button(row,text='共享并生成二维码',command=open_pair).pack(side='left');ttk.Button(row,text='停止共享',command=stop).pack(side='right')
    code=ttk.Label(parent);code.pack(pady=5);link=tk.StringVar()
    ttk.Entry(parent,textvariable=link,state='readonly').pack(fill='x')
    ttk.Label(parent,textvariable=status,wraplength=580).pack(anchor='w',pady=5)
    def quit_window():
        stop();root.destroy()
    root.protocol('WM_DELETE_WINDOW',quit_window);refresh()
    selected=set(args.share)
    if selected and selected.issubset(items):
        for i,ident in enumerate(items):
            if ident in selected:box.selection_set(i)
        root.after_idle(open_pair)
    root.mainloop()
if __name__=='__main__':main()
