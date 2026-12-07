package org.easyread.tablet;
import android.content.*;
import org.json.*;
import java.io.*;
import java.net.URI;
import java.util.*;

public class CheckTransfer {
    static class Memory extends Context implements SharedPreferences,SharedPreferences.Editor {
        final Map<String,String> map=new HashMap<>();
        final File home;
        Memory(File home){this.home=home;}
        public File getFilesDir(){return home;}
        public SharedPreferences getSharedPreferences(String n,int m){return this;}
        public Map<String,?> getAll(){return map;}
        public String getString(String k,String d){return map.getOrDefault(k,d);}
        public Editor edit(){return this;}
        public Editor putString(String k,String v){map.put(k,v);return this;}
        public Editor remove(String k){map.remove(k);return this;}
        public boolean commit(){return true;}
    }
    static JSONObject pos(String id,double ratio)throws Exception{return new JSONObject().put("block",id).put("off",0.3).put("ratio",ratio);}
    static void require(boolean ok){if(!ok)throw new AssertionError();}
    public static void main(String[] args)throws Exception{
        JSONObject setup=new JSONObject(new BufferedReader(new InputStreamReader(System.in,"UTF-8")).readLine());
        String base=setup.getString("base"),pin=setup.getString("pin"),id=setup.getString("id"),path="/books/"+id+"/progress";
        try {new Connection(base,"0".repeat(64),"").json("/library",null);throw new AssertionError();}catch(javax.net.ssl.SSLException expected){}
        Connection initial=new Connection(base,pin,"");
        Connection conn=new Connection(base,pin,initial.json("/pair",new JSONObject().put("code",setup.getString("code"))).getString("token"));
        Shelf shelf=new Shelf(new Memory(new File(args[0])));
        require(conn.json("/library",null).getJSONArray("books").length()==1);
        shelf.download(conn,id,"Test");
        require(new File(shelf.directory(id),"source.html").isFile());
        shelf.record(id,pos("web-1",.1));
        try{shelf.sync(new Connection("https://127.0.0.1:1",pin,""),id);throw new AssertionError();}catch(IOException expected){}
        require(shelf.pending(id)!=null);
        JSONObject sent=shelf.sync(conn,id);
        require(shelf.pending(id)==null && sent.getJSONObject("position").getString("block").equals("web-1"));
        shelf.record(id,pos("web-2",.4));
        conn.json(path,new JSONObject().put("version",sent.getString("version")).put("position",pos("web-3",.7)));
        JSONObject conflict=shelf.sync(conn,id);
        require(conflict.getBoolean("conflict") && shelf.pending(id)!=null);
        shelf.choose(id,conflict,false);
        require(shelf.pending(id)==null && shelf.remote(id).getJSONObject("position").getString("block").equals("web-3"));
        shelf.record(id,pos("web-4",.8));
        conn.json(path,new JSONObject().put("version",conflict.getString("version")).put("position",pos("web-5",.9)));
        shelf.choose(id,shelf.sync(conn,id),true);
        require(shelf.sync(conn,id).getJSONObject("position").getString("block").equals("web-4") && shelf.pending(id)==null);
        System.out.println("配对、证书指纹、下载、离线重试和两种进度冲突选择通过");
    }
}
