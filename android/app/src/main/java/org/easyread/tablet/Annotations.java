package org.easyread.tablet;

import android.content.SharedPreferences;
import org.json.*;
import java.util.*;

// 本机显示合并电脑副本和待发送的修改。确认写入电脑以后才移出队列。
final class Annotations {
    final SharedPreferences prefs;
    Annotations(Shelf shelf){prefs=shelf.prefs;}
    JSONObject data(String key)throws JSONException{return new JSONObject(prefs.getString(key,"{}"));}
    static JSONObject copy(JSONObject x)throws JSONException{return new JSONObject(x.toString());}
    static JSONObject merge(JSONObject a,JSONObject b)throws JSONException{
        JSONObject out=copy(a);for(Iterator<String> it=b.keys();it.hasNext();){String k=it.next();out.put(k,b.get(k));}return out;
    }
    synchronized void migrate(String id)throws JSONException{
        if(prefs.contains("changes."+id))return;
        JSONArray old=new JSONArray(prefs.getString("marks."+id,"[]"));JSONObject changes=new JSONObject();
        for(int i=0;i<old.length();i++){
            JSONObject m=old.getJSONObject(i);String uid=UUID.randomUUID().toString();
            changes.put(uid,new JSONObject().put("id",uid).put("base","").put("patch",patch(m,m.optString("note"),m.optString("kind","mark"),m.optString("style","highlight"),m.optString("color","yellow"))));
        }
        prefs.edit().putString("changes."+id,changes.toString()).commit();
    }
    JSONObject patch(JSONObject s,String body,String kind,String style,String color)throws JSONException{
        JSONObject p=new JSONObject().put("anchor",s.optString("block","head")).put("key",s.optString("key",s.optString("block","head")))
            .put("quote",s.optString("quote")).put("body",body).put("color",color).put("style",style.equals("underline")?"underline":"marker")
            .put("kind",kind.equals("mark")||kind.equals("highlight")?"highlight":kind.equals("question")?"question":"note").put("tablet_kind",kind).put("deleted",false);
        for(String k:new String[]{"side","start","prefix","suffix"})if(s.has(k))p.put(k,s.get(k));return p;
    }
    synchronized JSONArray visible(String id)throws JSONException{
        migrate(id);JSONObject base=data("annotations."+id),q=data("changes."+id);
        for(Iterator<String> it=q.keys();it.hasNext();){String k=it.next();
            JSONObject prev=base.optJSONObject(k);base.put(k,merge(prev==null?new JSONObject():prev,q.getJSONObject(k).getJSONObject("patch")).put("id",k));}
        JSONArray out=new JSONArray();
        for(Iterator<String> it=base.keys();it.hasNext();){String k=it.next();JSONObject n=base.getJSONObject(k);
            if(n.optBoolean("deleted"))continue;n.put("block",n.optString("anchor","head")).put("note",n.optString("body"))
                .put("kind",n.optString("tablet_kind",n.optString("kind","highlight"))).put("pending",q.has(k));out.put(n);}
        return out;
    }
    synchronized void change(String id,String uid,JSONObject patch,JSONObject inverse)throws JSONException{
        migrate(id);JSONObject base=data("annotations."+id),q=data("changes."+id);
        JSONObject old=q.optJSONObject(uid),remote=base.optJSONObject(uid);
        JSONObject item=new JSONObject().put("id",uid).put("base",old!=null?old.optString("base"):remote!=null?remote.optString("version"):"")
            .put("patch",old==null?patch:merge(old.getJSONObject("patch"),patch));
        q.put(uid,item);
        SharedPreferences.Editor ed=prefs.edit().putString("changes."+id,q.toString());
        if(inverse==null)ed.remove("undo."+id);else ed.putString("undo."+id,new JSONObject().put("id",uid).put("patch",inverse).toString());ed.commit();
    }
    synchronized void undo(String id)throws JSONException{JSONObject item=data("undo."+id);if(item.has("id"))change(id,item.getString("id"),item.getJSONObject("patch"),null);}
    synchronized JSONObject queued(String id)throws JSONException{migrate(id);return data("changes."+id);}
    boolean sync(Connection c,String id)throws Exception{
        JSONObject sent=queued(id);JSONArray items=new JSONArray();
        int bytes=0;for(Iterator<String> it=sent.keys();it.hasNext();){
            JSONObject change=sent.getJSONObject(it.next());int length=change.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8).length;
            if(items.length()>0&&bytes+length>480*1024)break;
            items.put(change);bytes+=length+1;
        }
        JSONObject result=c.json("/books/"+id+"/annotations",items.length()==0?null:new JSONObject().put("changes",items));
        JSONArray rows=result.getJSONArray("notes"),conflicts=result.getJSONArray("conflicts");JSONObject base=new JSONObject();
        for(int i=0;i<rows.length();i++){JSONObject n=rows.getJSONObject(i);base.put(n.getString("id"),n);}
        synchronized(this){
            JSONObject latest=queued(id);
            for(int i=0;i<items.length();i++){
                JSONObject item=items.getJSONObject(i);String k=item.getString("id");JSONObject next=latest.optJSONObject(k);if(next==null)continue;
                boolean conflict=false;for(int j=0;j<conflicts.length();j++)if(k.equals(conflicts.optString(j)))conflict=true;
                if(conflict)continue;
                if(item.toString().equals(next.toString()))latest.remove(k);
                else if(base.has(k))next.put("base",base.getJSONObject(k).optString("version"));
            }
            prefs.edit().putString("annotations."+id,base.toString()).putString("changes."+id,latest.toString()).putString("conflicts."+id,conflicts.toString()).commit();
        }
        return conflicts.length()==0;
    }
    synchronized void resolve(String id,boolean local)throws JSONException{
        JSONObject q=queued(id),base=data("annotations."+id);JSONArray conflicts=new JSONArray(prefs.getString("conflicts."+id,"[]"));
        for(int i=0;i<conflicts.length();i++){
            String k=conflicts.getString(i);if(!local)q.remove(k);else if(q.has(k))q.getJSONObject(k).put("base",base.has(k)?base.getJSONObject(k).optString("version"):"");
        }
        prefs.edit().putString("changes."+id,q.toString()).remove("conflicts."+id).commit();
    }
}
