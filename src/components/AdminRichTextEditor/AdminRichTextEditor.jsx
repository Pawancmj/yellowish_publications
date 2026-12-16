import { useEffect, useRef } from "react";
import { Editor } from "@tinymce/tinymce-react";

import "tinymce/tinymce";
import "tinymce/icons/default";
import "tinymce/themes/silver";
import "tinymce/models/dom";

import "tinymce/plugins/advlist";
import "tinymce/plugins/autolink";
import "tinymce/plugins/lists";
import "tinymce/plugins/link";
import "tinymce/plugins/charmap";
import "tinymce/plugins/anchor";
import "tinymce/plugins/searchreplace";
import "tinymce/plugins/visualblocks";
import "tinymce/plugins/code";
import "tinymce/plugins/fullscreen";
import "tinymce/plugins/insertdatetime";
import "tinymce/plugins/table";
import "tinymce/plugins/help";
import "tinymce/plugins/wordcount";

import "tinymce/skins/ui/oxide/skin.min.css";

import "./AdminRichTextEditor.css";

const DEFAULT_HEIGHT = 320;

export default function AdminRichTextEditor({
  value = "",
  onChange,
  placeholder = "Write content...",
  height = DEFAULT_HEIGHT,
  disabled = false,
}) {
  const editorRef = useRef(null);
  const lastValueRef = useRef(value ?? "");

  useEffect(() => {
    lastValueRef.current = value ?? "";
  }, [value]);

  return (
    <div className={`admin-rte ${disabled ? "is-disabled" : ""}`}>
      <Editor
        licenseKey="gpl"
        value={value}
        disabled={disabled}
        onInit={(_, editor) => {
          editorRef.current = editor;
        }}
        onEditorChange={(content) => {
          if (content === lastValueRef.current) return;
          lastValueRef.current = content;
          onChange?.(content);
        }}
        init={{
          height,
          min_height: 220,
          menubar: false,
          branding: false,
          promotion: false,
          statusbar: true,
          placeholder,
          // CSS is imported by this module (Vite-bundled self-hosted TinyMCE).
          skin: false,
          content_css: false,
          plugins: [
            "advlist",
            "autolink",
            "lists",
            "link",
            "charmap",
            "anchor",
            "searchreplace",
            "visualblocks",
            "code",
            "fullscreen",
            "insertdatetime",
            "table",
            "help",
            "wordcount",
          ],
          toolbar:
            "undo redo | blocks | bold italic underline strikethrough | forecolor backcolor | " +
            "alignleft aligncenter alignright alignjustify | bullist numlist outdent indent | " +
            "link removeformat | help",
          block_formats:
            "Paragraph=p; Heading 1=h1; Heading 2=h2; Heading 3=h3",
          content_style: `
            body { font-family: "DM Sans", Inter, Arial, sans-serif; font-size: 15px; line-height: 1.75; color: #1f2a37; margin: 14px; }
            h1,h2,h3 { font-family: "Source Serif 4", Georgia, serif; color: #123a5c; line-height: 1.25; }
            h1 { font-size: 2rem; margin: 1.1em 0 .5em; }
            h2 { font-size: 1.6rem; margin: 1.1em 0 .5em; }
            h3 { font-size: 1.25rem; margin: 1em 0 .45em; }
            p { margin: 0 0 1em; }
            ul,ol { margin: 0 0 1em 1.4em; padding: 0; }
            a { color: #0f63d6; text-decoration: underline; }
            blockquote { border-left: 4px solid #df9200; margin: 1em 0; padding: .25em 0 .25em 1em; color: #4b5563; }
          `,
          link_default_target: "_blank",
          link_default_protocol: "https",
          link_assume_external_targets: "https",
          color_map: [
            "123A5C", "Navy",
            "DF9200", "Orange",
            "FFC94A", "Gold",
            "1A56DB", "Blue",
            "1F7A4D", "Green",
            "C0392B", "Red",
            "333333", "Dark gray",
            "666666", "Gray",
            "000000", "Black",
            "FFFFFF", "White",
            "FFF4D6", "Cream",
            "FDE8C8", "Peach",
          ],
          invalid_elements: "script,iframe,object,embed,form,input,textarea,button",
          extended_valid_elements: "span[*]",
          convert_unsafe_embeds: true,
        }}
      />
    </div>
  );
}
