package org.easyread.tablet;

import android.app.AlertDialog;
import android.text.*;
import android.view.*;
import android.view.inputmethod.InputMethodManager;
import android.widget.*;
import org.json.*;

final class ReadingControls {
    final MainActivity a;
    LinearLayout searchBox;
    Runnable pending;
    int searchVersion;
    ReadingControls(MainActivity activity){a=activity;}
    Spinner choice(LinearLayout form,String title,String[] labels,int selected){
        LinearLayout row=new LinearLayout(a);row.setGravity(Gravity.CENTER_VERTICAL);form.addView(row);
        row.addView(a.label(title,16),new LinearLayout.LayoutParams(0,-2,1));
        Spinner field=new Spinner(a);ArrayAdapter<String> adapter=new ArrayAdapter<>(a,android.R.layout.simple_spinner_dropdown_item,labels);
        field.setAdapter(adapter);field.setSelection(Math.max(0,selected));row.addView(field,new LinearLayout.LayoutParams(a.dp(148),a.dp(48)));return field;
    }
    void appearance(){try{
        JSONObject pref=a.views.appearance();LinearLayout form=a.col();form.setPadding(a.dp(14),0,a.dp(14),0);
        int[] sizes={17,19,21,24,28},widths={28,35,42};double[] lines={1.6,1.9,2.2};
        Spinner font=choice(form,"正文字体",new String[]{"衬线","无衬线"},"sans".equals(pref.optString("font"))?1:0);
        int si=2,wi=1,li=1;for(int i=0;i<sizes.length;i++)if(sizes[i]==pref.optInt("size"))si=i;
        for(int i=0;i<3;i++){if(widths[i]==pref.optInt("width"))wi=i;if(lines[i]==pref.optDouble("line"))li=i;}
        Spinner size=choice(form,"字号",new String[]{"17","19","21","24","28"},si);
        Spinner width=choice(form,"行宽",new String[]{"较窄","标准","较宽"},wi);
        Spinner line=choice(form,"行距",new String[]{"紧凑","标准","宽松"},li);
        Spinner order=choice(form,"双语顺序",new String[]{"原文在前","译文在前"},"zh".equals(pref.optString("order"))?1:0);
        android.widget.Switch night=new android.widget.Switch(a);night.setText("夜间阅读");night.setMinHeight(a.dp(48));night.setChecked(pref.optBoolean("dark"));form.addView(night);
        ScrollView scroll=new ScrollView(a);scroll.addView(form);new AlertDialog.Builder(a).setTitle("阅读外观").setView(scroll)
            .setNegativeButton("取消",null).setPositiveButton("应用",(d,n)->{try{
                pref.put("size",sizes[size.getSelectedItemPosition()]).put("width",widths[width.getSelectedItemPosition()])
                    .put("line",lines[line.getSelectedItemPosition()]).put("font",font.getSelectedItemPosition()==1?"sans":"serif")
                    .put("order",order.getSelectedItemPosition()==1?"zh":"en").put("dark",night.isChecked());
                a.shelf.prefs.edit().putString("appearance",pref.toString()).putInt("textZoom",Math.round(pref.getInt("size")*100/21f)).apply();
                if(!a.views.pdf&&a.views.original!=null)a.views.original.getSettings().setTextZoom(a.shelf.prefs.getInt("textZoom",100));
                a.views.applyAppearance();a.updateBar();
            }catch(Exception e){a.failure(e);}}).show();
    }catch(Exception e){a.failure(e);}}
    void closeSearch(){
        searchVersion++;if(pending!=null)a.handler.removeCallbacks(pending);
        if(searchBox==null)return;
        if(a.views!=null)a.views.both("search('',0)");
        if(searchBox.getParent() instanceof ViewGroup)((ViewGroup)searchBox.getParent()).removeView(searchBox);
        searchBox=null;
    }
    void search(){
        if(searchBox!=null){closeSearch();return;}
        searchBox=a.col();searchBox.setPadding(a.dp(8),0,a.dp(8),0);a.frame.addView(searchBox,1);
        LinearLayout row=new LinearLayout(a);row.setGravity(Gravity.CENTER_VERTICAL);searchBox.addView(row);
        EditText input=new EditText(a);input.setTextSize(15);input.setSingleLine();input.setHint("查找原文和译文");row.addView(input,new LinearLayout.LayoutParams(0,-2,1));
        TextView count=a.label("0 / 0",13),preview=a.label("",13);row.addView(count);searchBox.addView(preview);preview.setMaxLines(1);preview.setVisibility(View.GONE);
        android.view.View.OnClickListener navigate=v->{
            final int version=++searchVersion;
            int step=v==null?0:(Integer)v.getTag();
            a.js("search("+JSONObject.quote(input.getText().toString())+","+step+")",raw->{if(version!=searchVersion)return;
                try{JSONObject hit=new JSONObject(raw);count.setText(hit.optInt("index")+" / "+hit.optInt("count"));
                    preview.setText(hit.optString("snippet"));preview.setVisibility(hit.has("snippet")?View.VISIBLE:View.GONE);
                }catch(Exception ignored){}});
        };
        for(int i:new int[]{-1,1}){Button b=a.dock.control(row,i==-1?"‹":"›",()->{},false);b.setContentDescription(i==-1?"上一处":"下一处");b.setTag(i);b.setOnClickListener(navigate);}
        a.dock.control(row,"×",this::closeSearch,false).setContentDescription("关闭查找");
        input.addTextChangedListener(new TextWatcher(){public void beforeTextChanged(CharSequence s,int st,int c,int after){}
            public void onTextChanged(CharSequence s,int st,int before,int count){if(pending!=null)a.handler.removeCallbacks(pending);pending=()->navigate.onClick(null);a.handler.postDelayed(pending,180);}
            public void afterTextChanged(Editable e){}});
        input.requestFocus();((InputMethodManager)a.getSystemService(a.INPUT_METHOD_SERVICE)).showSoftInput(input,InputMethodManager.SHOW_IMPLICIT);
    }
}
