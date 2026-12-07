package org.easyread.tablet;

import android.content.*;
import org.json.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.zip.*;
import javax.net.ssl.HttpsURLConnection;

final class Shelf {
    final File root;
    final Map<File,Integer> reading=new HashMap<>();
    final Set<File> retired=new HashSet<>();
    final SharedPreferences prefs;
    Shelf(Context c){root=new File(c.getFilesDir(),"books");root.mkdirs();prefs=c.getSharedPreferences("shelf",0);}
    static String string(InputStream in,int limit) throws IOException {
        if(in==null)throw new IOException("没有响应");
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        copy(in,out,limit);
        return out.toString("UTF-8");
    }
    static long copy(InputStream in,OutputStream out,long limit) throws IOException {
        byte[] buf=new byte[32768];long size=0;
        for(int n;(n=in.read(buf))!=-1;){size+=n;if(size>limit)throw new IOException("文献超过大小上限");out.write(buf,0,n);}
        return size;
    }
    static JSONObject object(File f)throws Exception{
        try(InputStream in=new FileInputStream(f)){return new JSONObject(string(in,64*1024*1024));}
    }
    static File child(File dir,String path)throws IOException{
        File candidate=new File(dir,path).getCanonicalFile();
        if(!candidate.getPath().startsWith(dir.getCanonicalPath()+File.separator))throw new IOException("无效资源路径");
        return candidate;
    }
    File directory(String id){String p=prefs.getString("dir."+id,null);return p==null?null:new File(root,p);}
    List<String> ids(){List<String> ids=new ArrayList<>();for(String k:prefs.getAll().keySet())if(k.startsWith("dir."))ids.add(k.substring(4));Collections.sort(ids);return ids;}
    static void remove(File f){if(f.isDirectory()){File[] list=f.listFiles();if(list!=null)for(File item:list)remove(item);}f.delete();}
    synchronized File retain(String id){File dir=directory(id);if(dir!=null)reading.put(dir,reading.getOrDefault(dir,0)+1);return dir;}
    void release(File dir){boolean discard;synchronized(this){int count=reading.getOrDefault(dir,0);if(count>1){reading.put(dir,count-1);return;}reading.remove(dir);discard=retired.remove(dir);}if(discard)remove(dir);}
    void download(Connection link,String id,String title)throws Exception{
        if(!id.matches("[0-9a-f]{12}"))throw new IOException("无效文献");
        File dir=new File(root,id+"-"+UUID.randomUUID());if(!dir.mkdir())throw new IOException("无法建立文献目录");
        HttpsURLConnection c=link.open("/books/"+id+"/bundle");boolean done=false;
        try{
            int code=c.getResponseCode();
            if(code!=200)throw new IOException(code==404?"电脑未共享该文献":code==409?"电脑正在更新文献，请稍后重试":"下载失败（"+code+"）");
            try(ZipInputStream zip=new ZipInputStream(new BufferedInputStream(c.getInputStream()))){
                long bytes=0;int count=0;
                for(ZipEntry e;(e=zip.getNextEntry())!=null;){
                    if(e.isDirectory()||++count>6000)throw new IOException("文献包格式无效");
                    File file=child(dir,e.getName());
                    if(file.exists())throw new IOException("重复的资源");
                    file.getParentFile().mkdirs();
                    try(OutputStream out=new FileOutputStream(file)){bytes+=copy(zip,out,734003200L-bytes);}
                }
            }
            JSONObject p=object(new File(dir,"paper.json"));p.getJSONObject("meta");p.getJSONArray("blocks");
            JSONObject progress=object(new File(dir,"progress.json"));
            File old;
            synchronized(this){old=directory(id);
            SharedPreferences.Editor editor=prefs.edit().putString("dir."+id,dir.getName()).putString("title."+id,title);
            editor.putString("revision."+id,c.getHeaderField("X-EasyRead-Revision"));
            if(old==null)editor.putString("remote."+id,progress.toString());
            if(!editor.commit())throw new IOException("保存失败");
            done=true;if(old!=null&&reading.containsKey(old)){retired.add(old);old=null;}}
            if(old!=null)remove(old);
        } finally {c.disconnect();if(!done)remove(dir);}
    }
    JSONObject remote(String id)throws JSONException{return new JSONObject(prefs.getString("remote."+id,"{}"));}
    JSONObject pending(String id)throws JSONException{String s=prefs.getString("pending."+id,null);return s==null?null:new JSONObject(s);}
    synchronized void record(String id,JSONObject p)throws JSONException{
        JSONObject prev=pending(id);
        if(prev==null && p.toString().equals(remote(id).optString("position")))return;
        String version=prev==null?remote(id).optString("version"):prev.getString("version");
        prefs.edit().putString("pending."+id,new JSONObject().put("version",version).put("position",p).toString()).commit();
    }
    JSONObject sync(Connection link,String id)throws Exception{
        JSONObject local=pending(id);
        JSONObject result=link.json("/books/"+id+"/progress",local);
        synchronized(this){
            JSONObject latest=pending(id);
            if(!result.optBoolean("conflict")){
                SharedPreferences.Editor edit=prefs.edit().putString("remote."+id,result.toString());
                if(latest==null || (local!=null && latest.toString().equals(local.toString())))edit.remove("pending."+id);
                else if(local!=null)edit.putString("pending."+id,latest.put("version",result.getString("version")).toString());
                else if(!latest.optString("version").equals(result.optString("version")))result.put("conflict",true);
                edit.commit();
            }
        }
        return result;
    }
    synchronized void choose(String id,JSONObject remote,boolean useLocal)throws Exception{
        JSONObject local=pending(id);remote.remove("conflict");
        SharedPreferences.Editor edit=prefs.edit().putString("remote."+id,remote.toString());
        if(useLocal && local!=null)edit.putString("pending."+id,local.put("version",remote.getString("version")).toString());
        else edit.remove("pending."+id);
        edit.commit();
    }
}
