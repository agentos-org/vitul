#include <napi/native_api.h>
#include <memory>
#include <string>

extern "C" bool vitul_dispatch(const uint8_t*, size_t, void*,
                               bool (*)(void*, const uint8_t*, size_t), void (*)(void*));
extern "C" void vitul_shutdown();

namespace {
void Receive(napi_env env, napi_value callback, void*, void* data) {
    std::unique_ptr<std::string> text(static_cast<std::string*>(data));
    // Node-API also drains queued messages when the environment is closing.
    if (!env || !callback) return;
    napi_value arg, receiver;
    if (napi_create_string_utf8(env, text->data(), text->size(), &arg) == napi_ok &&
        napi_get_undefined(env, &receiver) == napi_ok) {
        napi_call_function(env, receiver, callback, 1, &arg, nullptr);
    }
}

bool Send(void* context, const uint8_t* data, size_t size) {
    auto fn = static_cast<napi_threadsafe_function>(context);
    auto text = std::make_unique<std::string>(reinterpret_cast<const char*>(data), size);
    // Backpressure applies to a Rust worker, never the ArkTS UI thread.
    if (napi_call_threadsafe_function(fn, text.get(), napi_tsfn_blocking) != napi_ok) return false;
    text.release();
    return true;
}

void Release(void* context) {
    napi_release_threadsafe_function(static_cast<napi_threadsafe_function>(context), napi_tsfn_release);
}

napi_value Dispatch(napi_env env, napi_callback_info info) {
    size_t argc = 2, len = 0;
    napi_value args[2], resource;
    napi_threadsafe_function fn;
    if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc != 2 ||
        napi_get_value_string_utf8(env, args[0], nullptr, 0, &len) != napi_ok || len > 17 * 1024 * 1024) {
        napi_throw_type_error(env, nullptr, "Invalid OpenTool request or request too large");
        return nullptr;
    }
    std::string msg(len + 1, '\0');
    if (napi_get_value_string_utf8(env, args[0], msg.data(), msg.size(), &len) != napi_ok ||
        napi_create_string_utf8(env, "VitulOpenTool", NAPI_AUTO_LENGTH, &resource) != napi_ok ||
        napi_create_threadsafe_function(env, args[1], nullptr, resource, 32, 1, nullptr, nullptr,
                                        nullptr, Receive, &fn) != napi_ok ||
        !vitul_dispatch(reinterpret_cast<const uint8_t*>(msg.data()), len, fn, Send, Release)) {
        napi_throw_error(env, nullptr, "Could not start OpenTool request");
    }
    return nullptr;
}

napi_value Shutdown(napi_env, napi_callback_info) {
    vitul_shutdown();
    return nullptr;
}

napi_value Init(napi_env env, napi_value exports) {
    napi_property_descriptor methods[] = {
        {"dispatch", nullptr, Dispatch, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"shutdown", nullptr, Shutdown, nullptr, nullptr, nullptr, napi_default, nullptr}
    };
    napi_define_properties(env, exports, 2, methods);
    return exports;
}

napi_module module = {1, 0, nullptr, Init, "vitul", nullptr, {nullptr}};
}  // namespace

extern "C" __attribute__((constructor)) void RegisterVitul() {
    napi_module_register(&module);
}
