"""平板只提交本次编辑的字段，桌面端的附件、回复和跨段定位原样保留。"""
import hashlib
import json
import re

from easyread.library.store import apply_ops, dir_lock, now_iso, write_json_atomic


def token(note):
    return hashlib.sha256(json.dumps(note, sort_keys=True, ensure_ascii=False).encode()).hexdigest() if note else ''


def annotations(ws, request=None):
    with dir_lock(ws.root):
        reader = ws.load('reader') or {}
        notes = reader.get('notes') or {}
        conflicts, ops = [], []
        changes=(request or {}).get('changes', [])
        if not isinstance(changes,list) or any(not isinstance(item,dict) for item in changes):
            raise ValueError('批注修改列表格式错误')
        for item in changes:
            ident = item['id']
            if ident == '@paper':
                old=reader.get('paper_note') or {}
                patch=item['patch']
                if not isinstance(patch,dict) or not isinstance(patch.get('body',''),str):
                    raise ValueError('论文笔记格式错误')
                body='' if patch.get('deleted') else patch.get('body',old.get('body',''))
                if old.get('body','')==body:continue
                if token(old)!=item.get('base',''):
                    conflicts.append(ident)
                    continue
                ops.append({'op':'paper_note','body':body,'at':max(now_iso(),old.get('at',''))})
                continue
            if not isinstance(ident, str) or not re.fullmatch(r'[\w.-]{1,128}', ident):
                raise ValueError('无效批注编号')
            old = notes.get(ident, {})
            patch = item['patch']
            if not isinstance(patch, dict):
                raise ValueError('批注格式错误')
            allowed = {'anchor','key','side','start','prefix','suffix','quote','kind','style','color','body','deleted','tablet_kind'}
            if not patch.keys() <= allowed or not all(isinstance(v,(str,int,bool)) for v in patch.values()):
                raise ValueError('无效批注字段')
            if all(old.get(k) == v for k,v in patch.items()):
                continue
            if token(old) != item.get('base', ''):
                conflicts.append(ident)
                continue
            at = max(now_iso(), old.get('updated',''))
            note = dict(old, **patch)
            note.update(id=ident, updated=at, created=old.get('created') or at)
            ops.append({'op':'note','note':note,'at':at})
        if ops:
            apply_ops(reader,ops)
            ws._journal(ops,'android-tablet')
            ws._snapshot()
            write_json_atomic(ws.reader_path, reader)
        result = []
        for ident,n in (reader.get('notes') or {}).items():
            if not isinstance(n,dict): continue
            # 只传阅读所需信息，附件和问答历史继续由桌面保存。
            fields = ('anchor','key','side','start','prefix','suffix','quote','parts','kind','style','color','body','deleted','unmarked','tablet_kind')
            row = {k:n[k] for k in fields if k in n}
            result.append(dict(row,id=ident,version=token(n)))
        paper=reader.get('paper_note')
        if paper:
            result.append({'id':'@paper','version':token(paper),'body':paper.get('body',''),'deleted':not bool(paper.get('body')),
                           'kind':'paper','tablet_kind':'paper','anchor':'head'})
        return {'notes':result,'conflicts':conflicts}
