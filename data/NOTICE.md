# Tokenizer data

The bundled o200k_base vocabulary is the unmodified OpenAI rank file.

- Source [o200k_base.tiktoken](https://openaipublic.blob.core.windows.net/encodings/o200k_base.tiktoken)
- Encoding definition [openai/tiktoken](https://github.com/openai/tiktoken/blob/main/tiktoken_ext/openai_public.py)
- SHA-256 `446a9538cb6c348e3516120d7c08b09f57c36495e2acfffe59a5bf8b0cfb1a2d`
- The accompanying tiktoken MIT license is in `LICENSE.txt`.

The JavaScript counter implements ordinary text token counting locally. Its pre-tokenization expression adapts the expression in OpenAI's encoding definition to JavaScript Unicode regular expressions. Unicode properties can vary across browser versions. No model or server-side accounting method is inferred from the choice of vocabulary.
